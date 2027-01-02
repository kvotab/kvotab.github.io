/* ==========================================================================
   logn.html: THE PAGE AS AN ADDRESS, AND AS WHAT IT KEEPS

   Everything a visitor has set -- the distributions with what is typed in
   them, and the settings that change how they are read -- as one plain
   object, the page's state. It is written into an address a person can read
   and write,

       logn.html#A=gm:3,gsd:2,name:Kd&B=mean:5,sd:2&unit=mg/L

   and into the browser's storage between visits. Both can come from
   anywhere, so what is read back is taken piece by piece: a metric, a field
   or a setting the page does not have is left, a text too long is left, and
   nothing of it is ever run. logn/tests/test-link.mjs checks it under Node.
   It is LognLink in the browser and has nothing of the page in it.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root.LognModel, root.LognNumber);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognLink = api;
}(typeof self !== 'undefined' ? self : this, function (LognModel, LognNumber) {
  'use strict';

  const LETTERS = 'ABCDEFGH';
  const NAME_LENGTH = 24, FIELD_LENGTH = 200, DATA_LENGTH = 2000000;

  /* The settings, as a new page has them, and what each can be. */
  const SETTINGS = Object.freeze({
    digits: '5', unit: '', mark: '.', axis: 'log', curves: 'both', raw: true,
    min: '0.1', max: '99.9', band: true, from: '5', to: '95', line: true, at: '50',
    percentiles: '5 25 50 75 95', a: '', b: '',
  });
  const CHOICES = Object.freeze({
    digits: ['3', '5', '7', '10'], mark: ['.', ','], axis: ['log', 'log10', 'linear'], curves: ['both', 'one', 'pdf', 'cdf', 'plot'],
  });
  const UNIT_LENGTH = 20;

  /* Each metric's name in an address. A percentile is p with its number,
     p95, and the probability of an interval p alone. */
  const WORDS = Object.freeze({
    mu: 'mu', mean: 'mean', GM: 'gm', mode: 'mode', sigma: 'sigma', SD: 'sd', GSD: 'gsd', CV: 'cv', error: 'ef',
  });
  const METRIC_OF_WORD = Object.freeze(Object.fromEntries(Object.entries(WORDS).map(([metric, word]) => [word, metric])));
  const METRICS = [...Object.keys(WORDS), 'percentile', 'minmax', 'data', 'product'];
  /* The fields each metric's panel keeps. */
  const FIELDS = Object.freeze({
    ...Object.fromEntries(Object.keys(WORDS).map((metric) => [metric, [LognModel.METRIC_FIELD[metric]]])),
    percentile: ['p', 'x'], minmax: ['min', 'max', 'p'], data: ['data', 'data_method', 'data_comma'], product: ['product'],
  });

  const string = (v, length) => (typeof v === 'string' && v.length <= length ? v : undefined);

  /* A selection the page can work with, or null. */
  function goodMetrics(metrics) {
    if (!Array.isArray(metrics) || metrics.length > LognModel.SLOT_COUNT || !metrics.every((m) => METRICS.includes(m))) return null;
    if (metrics.length === 2 && (metrics[0] === metrics[1] || !LognModel.pairAllowed(metrics[0], metrics[1]))) return null;
    return metrics.slice();
  }

  /** The settings of a state, each one it has that can be, and otherwise a new page's. */
  function cleanSettings(given) {
    const out = { ...SETTINGS };
    if (!given || typeof given !== 'object') return out;
    for (const [key, fresh] of Object.entries(SETTINGS)) {
      const v = given[key];
      if (CHOICES[key]) { if (CHOICES[key].includes(v)) out[key] = v; }
      else if (typeof fresh === 'boolean') { if (typeof v === 'boolean') out[key] = v; }
      else out[key] = string(v, key === 'unit' ? UNIT_LENGTH : FIELD_LENGTH) ?? fresh;
    }
    return out;
  }

  /**
   * A state read back, with only what the page has in it; or null where it
   * holds no distribution.
   *
   * @param {*} given
   * @returns {?{dists: Object[], active: string, settings: Object}}
   */
  function clean(given) {
    if (!given || typeof given !== 'object' || !Array.isArray(given.dists)) return null;
    const dists = [];
    for (const dist of given.dists) {
      if (!dist || typeof dist !== 'object' || dists.length >= LETTERS.length) continue;
      const { letter } = dist, metrics = goodMetrics(dist.metrics);
      if (typeof letter !== 'string' || letter.length !== 1 || !LETTERS.includes(letter) || !metrics || dists.some((d) => d.letter === letter)) continue;
      const values = {};
      for (const metric of METRICS) for (const slot of [1, 2]) {
        const key = LognModel.storeKey(metric, slot), store = dist.values && typeof dist.values === 'object' ? dist.values[key] : null;
        if (!store || typeof store !== 'object') continue;
        for (const field of FIELDS[metric]) {
          const v = string(store[field], field === 'data' ? DATA_LENGTH : FIELD_LENGTH);
          if (v !== undefined) (values[key] || (values[key] = {}))[field] = v;
        }
      }
      const order = Array.isArray(dist.order) && dist.order.length === metrics.length && metrics.every((m) => dist.order.includes(m)) ? dist.order.slice() : metrics.slice();
      dists.push({
        letter, name: string(dist.name, NAME_LENGTH) ?? letter, metrics, order, values,
        pick: [1, 2].includes(dist.pick) ? dist.pick : 0, visible: dist.visible !== false,
      });
    }
    if (!dists.length) return null;
    /* the chart always has one to draw */
    if (!dists.some((dist) => dist.visible)) dists[0].visible = true;
    return { dists, active: dists.some((dist) => dist.letter === given.active) ? given.active : dists[0].letter, settings: cleanSettings(given.settings) };
  }

  /**
   * A state with less in it, for where there is no room for all: the largest
   * data sets go, one after the other, until what is left has at most `most`
   * characters. A distribution that is given by its data is given by the μ
   * and σ that were fitted to them instead.
   *
   * @param {Object} state
   * @param {number} most
   * @returns {{state: Object, left: Array<{letter: string, fitted: boolean}>}}
   *   `left` the distributions whose data are not in it
   */
  function lighter(state, most) {
    const key = LognModel.storeKey('data', 1), left = [];
    const dists = state.dists.map((dist) => ({ ...dist, values: { ...dist.values } })), out = { ...state, dists };
    const size = (dist) => ((dist.values[key] || {}).data || '').length;
    while (JSON.stringify(out).length > most) {
      const dist = dists.reduce((a, b) => (size(b) > size(a) ? b : a));
      if (!size(dist)) break;
      const given = dist.metrics[0] === 'data', fit = given ? LognModel.resolve(dist.metrics, dist.values, 5).stats : null;
      delete dist.values[key];
      if (given) {
        dist.metrics = ['mu', 'sigma'];
        dist.order = ['mu', 'sigma'];
        dist.pick = 0;
        dist.values[LognModel.storeKey('mu', 1)] = { mu: fit ? LognNumber.write(fit.mu) : '' };
        dist.values[LognModel.storeKey('sigma', 2)] = { sigma: fit ? LognNumber.write(fit.sigma) : '' };
      }
      left.push({ letter: dist.letter, fitted: !!fit });
    }
    return { state: out, left };
  }

  /* ---- The address ---------------------------------------------------------- */

  /* A text with no half of a pair in it, which an address cannot have; and
     one cut to a length with none left at its end. */
  const whole = (text) => String(text).replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) => (c.length === 2 ? c : ''));
  const cut = (text, length) => whole(String(text).slice(0, length));

  /* Blanks as +, and as few others written with % as the address can do
     with: / in mg/L stays as it is. */
  const pack = (text) => encodeURIComponent(whole(text)).replace(/%20/g, '+').replace(/%2F/g, '/').replace(/%C2%B7/g, '·');
  function unpack(text) {
    try { return decodeURIComponent(text.replace(/\+/g, ' ')); } catch (error) { return null; }
  }
  /* Some programs write the marks of an address with % as well, gm%3A3 for
     gm:3: taken back where `mark` is nowhere as it is. */
  function unmarked(text, mark) {
    if (text.includes(mark) || !text.toUpperCase().includes(encodeURIComponent(mark))) return text;
    try { return /%25/.test(text) ? decodeURIComponent(text) : text.replace(/%(?:3A|2C|3D|26)/gi, decodeURIComponent); } catch (error) { return text; }
  }
  /* A typed number with a point and nothing between its digits; a text that
     is no number, as it was typed. */
  function plain(text, kind) {
    const got = LognNumber.read(text, kind);
    return got.state === 'number' ? String(got.value) : String(text || '').trim();
  }

  /**
   * The address of a state: what goes after the #. Only the settings that
   * are not a new page's are in it.
   *
   * @param {{dists: Object[], active: string, settings: Object}} state
   */
  function encode(state) {
    const parts = [];
    for (const dist of state.dists) {
      const slots = LognModel.slotMetrics(dist.metrics), words = [];
      const add = (word, value) => words.push(`${word}:${pack(value)}`);
      slots.forEach((metric, index) => {
        if (!metric) return;
        const store = dist.values[LognModel.storeKey(metric, index + 1)] || {};
        const typed = (field, kind) => plain(store[field], kind);
        /* p_ where which percentile it is has not been said */
        if (metric === 'percentile') add(`p${LognNumber.read(store.p, 'percent').state === 'number' ? typed('p', 'percent') : '_'}`, typed('x'));
        else if (metric === 'minmax') { add('min', typed('min')); add('max', typed('max')); add('p', typed('p', 'percent')); }
        else if (metric === 'product') add('product', String(store.product || '').trim());
        else if (metric === 'data') {
          const { values, below } = LognNumber.data(store.data, store.data_comma);
          /* 1e+21 without its plus, which is a blank in an address */
          add('data', [...values.map(String), ...below.map((v) => `<${v}`)].join(' ').replace(/e\+/g, 'e'));
          if (store.data_method && store.data_method !== 'MLE') add('fit', store.data_method.toLowerCase());
        } else add(WORDS[metric], typed(LognModel.METRIC_FIELD[metric], LognModel.kindOf(LognModel.METRIC_FIELD[metric])));
      });
      if (dist.pick) add('pick', String(dist.pick + 1));
      if ((dist.name || '').trim() && dist.name.trim() !== dist.letter) add('name', dist.name.trim());
      if (!dist.visible) add('hidden', '1');
      parts.push(`${dist.letter}=${words.join(',')}`);
    }
    if (state.dists.length > 1 && state.active !== state.dists[0].letter) parts.push(`selected=${state.active}`);
    const s = state.settings, differs = (...keys) => keys.some((key) => s[key] !== SETTINGS[key]);
    const percent = (text) => plain(text, 'percent');
    if (differs('unit')) parts.push(`unit=${pack(s.unit)}`);
    if (differs('digits')) parts.push(`digits=${s.digits}`);
    if (differs('percentiles')) parts.push(`percentiles=${LognNumber.percentiles(s.percentiles).filter((v) => v !== null).join(',')}`);
    if (differs('a', 'b')) parts.push(`limits=${pack(plain(s.a))},${pack(plain(s.b))}`);
    if (differs('axis')) parts.push(`axis=${s.axis}`);
    if (differs('curves')) parts.push(`show=${s.curves}`);
    if (differs('min', 'max')) parts.push(`range=${pack(percent(s.min))},${pack(percent(s.max))}`);
    if (differs('band', 'from', 'to')) parts.push(`band=${s.band ? `${pack(percent(s.from))},${pack(percent(s.to))}` : 'off'}`);
    if (differs('line', 'at')) parts.push(`line=${s.line ? pack(percent(s.at)) : 'off'}`);
    if (differs('raw')) parts.push('raw=off');
    return parts.join('&');
  }

  /* One distribution of an address, or null; what is not understood goes
     into `strange`. */
  function decodeDist(letter, text, strange) {
    const dist = { letter, name: letter, metrics: [], values: {}, pick: 0, visible: true };
    const put = (metric, field, value) => {
      if (!dist.metrics.includes(metric) || (metric === 'percentile' && field === 'p')) dist.metrics.push(metric);
      const slot = metric === 'percentile' ? dist.metrics.length : dist.metrics.indexOf(metric) + 1;
      const key = LognModel.storeKey(metric, slot);
      (dist.values[key] || (dist.values[key] = {}))[field] = value;
    };
    for (const piece of unmarked(text, ':').split(',')) {
      if (!piece) continue;
      const colon = piece.indexOf(':');
      const word = colon < 0 ? null : unpack(piece.slice(0, colon)), value = colon < 0 ? null : unpack(piece.slice(colon + 1));
      const percent = word && /^p(_|(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)$/i.exec(word);
      const small = (word || '').toLowerCase();
      if (value === null || word === null) strange.push(piece);
      else if (percent) { put('percentile', 'p', percent[1].replace('_', '')); put('percentile', 'x', value); }
      else if (METRIC_OF_WORD[small]) put(METRIC_OF_WORD[small], LognModel.METRIC_FIELD[METRIC_OF_WORD[small]], value);
      else if (small === 'min' || small === 'max' || small === 'p') put('minmax', small, value);
      else if (small === 'data') put('data', 'data', value);
      else if (small === 'fit' && LognModel.FIT_METHODS.includes(value.toUpperCase())) put('data', 'data_method', value.toUpperCase());
      else if (small === 'product') put('product', 'product', value);
      else if (small === 'name') dist.name = cut(value, NAME_LENGTH);
      else if (small === 'pick' && /^[123]$/.test(value)) dist.pick = Number(value) - 1;
      else if (small === 'hidden') dist.visible = value !== '1';
      else strange.push(piece);
    }
    /* two percentile points are a percentile chosen alone */
    if (dist.metrics.join() === 'percentile,percentile') dist.metrics = ['percentile'];
    if (!dist.metrics.length || !goodMetrics(dist.metrics)) { strange.push(`${letter}=${text}`); return null; }
    return dist;
  }

  /**
   * The state an address holds.
   *
   * @param {string} hash  what is after the #, with or without it
   * @returns {?{state: ?Object, strange: string[]}} null where the address
   *   is not one of these; `state` null where it holds no distribution the
   *   page can make; `strange` the pieces that were not understood
   */
  function decode(hash) {
    const text = unmarked(String(hash || '').replace(/^#/, ''), '=');
    if (!/(?:^|&)[A-Ha-h]=/.test(text) || text.length > DATA_LENGTH) return null;
    const strange = [], dists = [], settings = {};
    let active = '';
    for (const part of text.split('&')) {
      if (!part) continue;
      const at = part.indexOf('='), key = at < 0 ? part : part.slice(0, at), raw = at < 0 ? '' : part.slice(at + 1);
      if (/^[A-Ha-h]$/.test(key)) {
        const dist = decodeDist(key.toUpperCase(), raw, strange);
        if (dist) dists.push(dist);
        continue;
      }
      const value = unpack(raw), two = value === null ? [] : value.split(',');
      if (value === null) strange.push(part);
      else if (key === 'selected') active = value.toUpperCase();
      else if (key === 'unit') settings.unit = cut(value, UNIT_LENGTH);
      else if (key === 'digits' || key === 'axis') settings[key] = value;
      else if (key === 'show') settings.curves = value;
      else if (key === 'percentiles') settings.percentiles = value.replace(/,/g, ' ');
      else if (key === 'limits') [settings.a, settings.b = ''] = two;
      else if (key === 'range' && two.length === 2) [settings.min, settings.max] = two;
      else if (key === 'band' && (value === 'off' || two.length === 2)) { settings.band = value !== 'off'; if (value !== 'off') [settings.from, settings.to] = two; }
      else if (key === 'line') { settings.line = value !== 'off'; if (value !== 'off') settings.at = value; }
      else if (key === 'raw') settings.raw = value !== 'off';
      else strange.push(part);
    }
    return { state: clean({ dists, active, settings }), strange };
  }

  return Object.freeze({ SETTINGS, CHOICES, LETTERS, NAME_LENGTH, UNIT_LENGTH, DATA_LENGTH, clean, cleanSettings, lighter, cut, encode, decode });
}));
