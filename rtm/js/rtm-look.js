/* ==========================================================================
   RTM.HTML: WHAT ITS CHARTS ARE DRAWN WITH

   The colours and the lines of the charts, for the light theme and for the
   dark one, with no page and no Plotly in it. Every chart of the page takes
   its colours from here, so that one place says what they are and they can
   be measured without a browser.

     COLOURS            ten colours for each theme, in the order they are given
     line(k, theme, kept)
                        the line of curve number k, counted from 0: { color, dash };
                        `kept`, that of a run kept beside, in the same colour
     symbol(k)          the mark of what was measured of it
     fill(k, theme)     the colour of a bar or a band number k
     field(k, theme)    that of a field number k on a map, paler, under its name
     tint(hex, alpha)   a colour let through
     shades(hex, n, theme)
                        n shades of one colour, for one thing at n places
     ramp(theme), along(p, theme)
                        a scale for what goes from little to much, for marks and lines
     zones(K, scale, theme)
                        K colours of a map's scale, for things in an order
     INKS               the text, the lines and the ground of a chart that is
                        drawn for a place outside the page: a picture, paper
     ROLES              the numbers of the colours that mean something
     share(homes, ticked, names, spared)
                        which number each thing on a chart has, so that one
                        species has one colour from chart to chart
     formula(name)      a species' name as print has it, Ca+2 with its charge
                        raised, in the marks a chart's text takes; null where
                        it is no formula, or stays as it is
     typesetter(names)  a function that sets every one of the names it finds
                        in a text so
     printed(chart, set)
                        a chart, { data, layout }, with all its words so set
     FIGURES, inLogs(v), count(n), three(v), percent(share)
                        how a number is written: under the pointer, a pH, how
                        many of a thing there are, a ratio, and a share

   THE TEN COLOURS stand out by at least 3 : 1 from everything a chart lies on
   in their theme (GROUNDS), as WCAG 2.2 asks of the parts of a chart that have
   to be seen. And any two of them can be told apart by a reader with the
   usual sight, and by one who sees no difference between red and green
   because the cones for either are missing: at least 14 and 9 as CIEDE2000
   counts, where 1 is what can just be seen side by side, and more between
   the first four, 20 and 13, since most charts have no more curves than
   that. The same number is the same colour in both themes, blue is blue,
   lighter or darker: what is said of "the blue curve" holds for a picture
   made of the chart in the other one. rtm/tests/test-look.js measures them.

   One global, RtmLook.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmModel || require('./rtm-model.js'));
  root.RtmLook = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel) {
  'use strict';

  // Blue, orange, green, red, violet, brown, pink, grey, olive, cyan.
  const COLOURS = {
    light: ['#196ea8', '#e96700', '#3d8e61', '#d01820', '#a076db', '#804e46', '#dc67a7', '#7f7f7f', '#7e9a4c', '#129fad'],
    dark: ['#348ac4', '#fa7d0c', '#4fa271', '#e11825', '#bda1ff', '#925c5e', '#e185b0', '#848484', '#d7d24e', '#40c1ca'],
  };
  const TEN = COLOURS.light.length;
  // What the charts lie on: the page, and the surface of its panels and hover boxes (resources/css/kvot.css).
  const GROUNDS = { light: ['#ffffff', '#f8f9fb'], dark: ['#0d1015', '#1b2128'] };
  const INKS = {
    light: { text: '#161b22', muted: '#5d6773', grid: '#dbe0e6', surface: '#f8f9fb', page: '#ffffff' },
    dark: { text: '#e4e8ec', muted: '#949ea9', grid: '#2c343d', surface: '#1b2128', page: '#0d1015' },
  };
  /*
    The colours that mean something of themselves, wherever they are used:
    what adds and what takes away, a source, what is past a limit or
    negative, what is all the rest together or is gone.
  */
  const ROLES = Object.freeze({ plus: 0, minus: 1, source: 2, bad: 3, rest: 7 });

  /*
    From the eleventh curve the colours come again, with a dash; and a run
    kept beside is dashed in the colours of the run on show. So the dashes
    are of two kinds: OWN, of the first ten curves, the next ten and so on,
    and KEPT, of the same curves of a kept run.
  */
  const OWN = ['solid', 'dot', 'dashdot', 'longdashdot'];
  const KEPT = ['dash', 'longdash', '10px,3px,2px,3px,2px,3px', '16px,4px,6px,4px'];
  const SYMBOLS = ['circle-open', 'square-open', 'diamond-open', 'triangle-up-open'];
  const tenth = (k, list) => list[Math.floor(k / TEN) % list.length];

  const colour = (k, theme) => COLOURS[theme][k % TEN];
  const line = (k, theme, kept = false) => ({ color: colour(k, theme), dash: tenth(k, kept ? KEPT : OWN) });
  const symbol = (k) => tenth(k, SYMBOLS);

  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgbHex = (v) => `#${v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
  const mix = (a, b, w) => { const to = hexRgb(b); return rgbHex(hexRgb(a).map((v, j) => v + w * (to[j] - v))); };
  /** A colour that lets what is under it through, `alpha` of it there. */
  const tint = (hex, alpha) => `rgba(${hexRgb(hex).join(',')},${alpha})`;
  /** A bar has no dash: from the eleventh the colours come again half way to the ground. */
  const fill = (k, theme) => (Math.floor(k / TEN) % 2 ? mix(colour(k, theme), GROUNDS[theme][0], 0.5) : colour(k, theme));
  /** A field covers much of a map, and has names and lines on it that are to be read: its colour is half the ground's. */
  const field = (k, theme) => mix(colour(k, theme), GROUNDS[theme][0], Math.floor(k / TEN) % 2 ? 0.75 : 0.5);

  // A colour in OKLab, [L, a, b]: L its lightness, 0 black to 1 white.
  function toOklab(h) {
    const [r, g, b] = hexRgb(h).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  const lightness = (h) => toOklab(h)[0];
  // Back from OKLab to a colour, its chroma eased off, the hue kept, until a screen can show it.
  function fromOklab([L, a, b]) {
    const lin = (k) => {
      const l = (L + k * (0.3963377774 * a + 0.2158037573 * b)) ** 3;
      const m = (L - k * (0.1055613458 * a + 0.0638541728 * b)) ** 3;
      const s = (L - k * (0.0894841775 * a + 1.291485548 * b)) ** 3;
      return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    };
    let k = 1;
    let rgb = lin(k);
    while (k > 0.01 && rgb.some((v) => v < -1e-7 || v > 1 + 1e-7)) { k *= 0.95; rgb = lin(k); }
    return rgbHex(rgb.map((v) => {
      const c = Math.min(1, Math.max(0, v));
      return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    }));
  }
  /*
    SHADES OF ONE COLOUR, for a species at several cells of a column: its own
    hue at equal steps of lightness, the first the faintest -- nearest the
    ground, light on a light page and dark on a dark one -- so that the
    further down the column, the more a curve stands out. The faintest still
    has its 3 : 1, and six are at least 0.06 apart in lightness.
  */
  const LIGHTNESS = { light: [0.62, 0.28], dark: [0.6, 0.92] };
  function shades(hex, n, theme) {
    if (n < 2) return [hex];
    const [from, to] = LIGHTNESS[theme];
    const [, a, b] = toOklab(hex);
    return Array.from({ length: n }, (_, j) => fromOklab([from + ((to - from) * j) / (n - 1), a, b]));
  }

  /*
    A SCALE FROM LITTLE TO MUCH for marks and thin lines: Viridis, of which
    each theme has the part that stands out from its ground by 3 : 1, the end
    that is nearest the ground being the start of the run, or the least. A
    map or a surface covers its ground, and has the whole of its scale.
  */
  const VIRIDIS = ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'];
  const PART = { light: [0.55, 0], dark: [0.39, 1] };
  /** The colour p of the way, 0 to 1, along the theme's part. */
  function along(p, theme) {
    const [from, to] = PART[theme];
    const at = (from + (to - from) * Math.min(1, Math.max(0, p))) * (VIRIDIS.length - 1);
    const i = Math.min(VIRIDIS.length - 2, Math.floor(at));
    return mix(VIRIDIS[i], VIRIDIS[i + 1], at - i);
  }
  /** The same as a chart's colour scale: [[0, colour], ..., [1, colour]]. */
  const ramp = (theme) => Array.from({ length: 12 }, (_, i) => [i / 11, along(i / 11, theme)]);

  // The colour scales of the Gradient, as Plotly has them, dark at 0: the zones' colours are sampled from the one chosen.
  const SCALES = {
    YlOrRd: [[0, '#800026'], [0.125, '#bd0026'], [0.25, '#e31a1c'], [0.375, '#fc4e2a'], [0.5, '#fd8d3c'], [0.625, '#feb24c'],
      [0.75, '#fed976'], [0.875, '#ffeda0'], [1, '#ffffcc']],
    Viridis: [[0, '#440154'], [0.0627, '#48186a'], [0.1255, '#472d7b'], [0.1882, '#424086'], [0.251, '#3b528b'], [0.3137, '#33638d'],
      [0.3765, '#2c728e'], [0.4392, '#26828e'], [0.502, '#21918c'], [0.5647, '#1fa088'], [0.6275, '#28ae80'], [0.6902, '#3fbc73'],
      [0.7529, '#5ec962'], [0.8157, '#84d44b'], [0.8784, '#addc30'], [0.9412, '#d8e219'], [1, '#fde725']],
    Cividis: [[0, '#00204c'], [0.0588, '#002a66'], [0.1176, '#00346e'], [0.1765, '#273f6c'], [0.2353, '#3c4a6b'], [0.2941, '#4c556b'],
      [0.3529, '#5b5f6d'], [0.4118, '#686a70'], [0.4706, '#757575'], [0.5294, '#838178'], [0.5882, '#928c78'], [0.6471, '#a19876'],
      [0.7059, '#b0a572'], [0.7647, '#c0b16d'], [0.8235, '#d1bf66'], [0.8824, '#e1cc5c'], [0.9412, '#f3db4f'], [1, '#ffe945']],
    Greys: [[0, '#000000'], [1, '#ffffff']],
  };
  // A scale's colour p of the way from its light end to its dark end, as Plotly blends it.
  function scaleAt(stops, p) {
    const x = Math.min(1, Math.max(0, 1 - p));
    for (let i = 1; i < stops.length; i++) {
      const [x0, c0] = stops[i - 1];
      const [x1, c1] = stops[i];
      if (x <= x1) return mix(c0, c1, (x - x0) / (x1 - x0));
    }
    return stops[stops.length - 1][1];
  }
  /*
    K colours for K zones in order, from the scale chosen, at equal steps of
    lightness between 0.12 and 0.92 of the way along it -- no zone white or
    black -- the first, the most oxidised, nearest the page: light to dark
    on a light page and dark to light on a dark one, so that the oxic water
    recedes and the more reduced a zone the more it stands out.
  */
  function zones(K, scale, theme) {
    const stops = SCALES[scale] || SCALES.YlOrRd;
    const fine = Array.from({ length: 161 }, (_, j) => { const p = 0.12 + (0.8 * j) / 160; return [p, lightness(scaleAt(stops, p))]; });
    const [L0, L1] = [fine[0][1], fine[fine.length - 1][1]];
    const out = [];
    for (let j = 0; j < K; j++) {
      const want = K === 1 ? (L0 + L1) / 2 : L0 + ((L1 - L0) * j) / (K - 1);
      let q = 1;
      while (q < fine.length - 1 && (fine[q][1] - want) * (L1 - L0) < 0) q++;
      const [pa, la] = fine[q - 1];
      const [pb, lb] = fine[q];
      out.push(scaleAt(stops, lb === la ? pb : pa + ((want - la) / (lb - la)) * (pb - pa)));
    }
    return theme === 'dark' ? out.reverse() : out;
  }

  /*
    ONE SPECIES, ONE COLOUR, from chart to chart. What is ticked on Against
    time comes first: each keeps the colour it has for as long as it is
    ticked, whatever is ticked or unticked beside it, and nothing else is
    given it. The other things on a chart keep the one they were given on
    another, unless something ticked has taken it since; a new one is given
    a colour nobody has, or that of the thing seen longest ago. Where a chart
    has more things on it than there are colours left, it is lent those of
    the ticked ones it does not have; and past ten it has them all again,
    with a dash. Neither of these is remembered.

      homes   what has been given: [name, number] pairs, the one seen longest ago first
      ticked  the names ticked on Against time, in their order
      names   the names on the chart, in its order
      spared  the numbers that mean something else on this chart, which none of its names is given

    Gives { of, homes }: `of`, a Map of each name of either list to its number; and what is given from now on.
  */
  // The order a new thing is given them in: grey last, which is also the colour of all the rest.
  const ORDER = [0, 1, 2, 3, 4, 5, 6, 8, 9, 7];
  function share(homes, ticked, names, spared = []) {
    const had = new Map(homes);
    const of = new Map();
    const taken = new Set();
    const lent = new Set();
    const give = (nm, k) => { of.set(nm, k); taken.add(k); };
    // Whose the number is, of those that are not on show: their place in the order they were seen in, none before all.
    const seen = (k) => homes.findIndex(([nm, own]) => own === k && !of.has(nm));
    const fresh = (not) => ORDER.filter((k) => !taken.has(k) && !not.includes(k)).sort((a, b) => seen(a) - seen(b))[0];
    const past = () => { let k = TEN; while (taken.has(k)) k += 1; return k; };
    for (const [list, not] of [[ticked, []], [names, spared]]) {
      const here = [...new Set(list)].filter((nm) => !of.has(nm));
      for (const nm of here) if (had.has(nm) && !taken.has(had.get(nm)) && !not.includes(had.get(nm))) give(nm, had.get(nm));
      for (const nm of here) {
        if (of.has(nm)) continue;
        let k = fresh(not);
        if (k === undefined && list === names) {
          const on = new Set(names.map((x) => of.get(x)));
          k = ORDER.find((c) => !on.has(c) && !not.includes(c));
          if (k !== undefined) lent.add(nm);
        }
        give(nm, k === undefined ? past() : k);
      }
    }
    const kept = [...of].filter(([nm, k]) => k < TEN && !lent.has(nm));
    const mine = new Set(kept.map(([, k]) => k));
    return { of, homes: [...homes.filter(([nm, k]) => !of.has(nm) && !mine.has(k)), ...kept] };
  }

  /*
    FORMULAS AS PRINT HAS THEM. A model writes a species PHREEQC's way, on
    one line: Ca+2, CO3-2, Fe(OH)2+. A chart's names and titles have it with
    its numbers lowered and its charge raised, in the marks <sub> and <sup>
    that a chart's text takes, in the picture made of it too. What is lowered
    and what is raised goes by the rule the model itself counts by
    (elementsOf and chargeOf in rtm-model.js), so that a chart says no more
    than the model knows:

      Ca+2, CO3-2, e-       the charge at the end
      Fe(OH)2+, CaX2        a number after a symbol or a bracket
      UO2_2(OH)2+2          PHREEQC's (UO2)2(OH)2+2 under the name the page
                            gives it: what stands before _2, twice
      CaSO4:2H2O            the water of a hydrate after a dot
      Ra226+2, C14          a nuclide, its mass number raised before it
      CO2(g), Fe(OH)3(am)   (g), (aq) and the like left as they are

    A name that is no formula stays as it stands: one with a word in it
    (Tracer1, HO2r) or with no element (A2). So does one that only looks like
    a formula: a charge of more than eight (U-238), and a number in a formula
    that is a mass number of its element (U238O2, C14O2). An exchanger, X, and
    a surface's sites, Hfo_w, are symbols among the elements.
  */
  const MINUS = '\u2212';
  const CHARGE_MOST = 8;
  /** Whether so many atoms of an element would be a mass number of it: the model's own window, of carbon 13 and 14 alone. */
  const massLike = (el, n) => {
    const w = theModel().ATOMIC_WEIGHTS[el];
    return n > 1 && (el === 'C' ? n === 13 || n === 14 : n >= 0.75 * w && n <= 1.35 * w);
  };
  function formula(name) {
    const { elementsOf, ATOMIC_WEIGHTS } = theModel();
    const text = String(name);
    if (text === 'e-') return `e<sup>${MINUS}</sup>`;
    const [state] = /\([a-z]+\)$/.exec(text) || [''];
    const whole = state ? text.slice(0, -state.length) : text;
    const z = /([+-])(\d*)$/.exec(whole);
    const body = z ? whole.slice(0, z.index) : whole;
    const made = elementsOf(body);
    if (!made || /[+-]/.test(body) || (z && !(Number(z[2] || 1) >= 1 && Number(z[2] || 1) <= CHARGE_MOST))) return null;
    const known = [...made.keys()].filter((el) => ATOMIC_WEIGHTS[el]);
    if (![...made.keys()].every((el) => ATOMIC_WEIGHTS[el] || /^[A-Z]$|_/.test(el))) return null;
    if (!known.length && (/\d/.test(body) || (z && z[2]))) return null;
    const charge = z ? `<sup>${z[2] === '1' ? '' : z[2]}${z[1] === '-' ? MINUS : '+'}</sup>` : '';
    // One element and a number: so many atoms of it, or, where the model counts one atom, a nuclide.
    const [, el, A] = /^([A-Z][a-z]?)(\d+)$/.exec(body) || [];
    if (el && Number(A) !== 1 && made.get(el) === 1) return `<sup>${A}</sup>${el}${charge}${state}`;
    let out = '';
    for (const piece of body.split(':')) {
      let set = '';
      let rest = piece;
      const lead = out && /^\d+(?:\.\d+)?/.exec(rest);
      if (lead) { set = lead[0]; rest = rest.slice(set.length); }
      let last = '';
      while (rest) {
        const [part, twice] = /^_(\d+)/.exec(rest) || /^(?:[A-Z][a-z]*(?:_[a-z]+)?|[()]|\d+(?:\.\d*)?|\.\d+)/.exec(rest) || [];
        if (!part) return null;
        if (twice) set = `(${set})<sub>${twice}</sub>`;
        else if (/^[\d.]/.test(part)) {
          if (ATOMIC_WEIGHTS[last] && massLike(last, Number(part))) return null;
          set += `<sub>${part}</sub>`;
        } else set += part;
        last = part;
        rest = rest.slice(part.length);
      }
      out += out ? `\u00b7${set}` : set;
    }
    return out + charge + state === text ? null : out + charge + state;
  }

  /**
   * A function that gives a text with every one of `names` in it as print has it (formula): a name standing by itself, not part
   * of a longer one or of a word. Names of no formula, and a text without any, are given back as they are.
   */
  const NONE = (text) => text;
  let lastNames = null;
  let lastSetter = NONE;
  function typesetter(names) {
    const key = [...names].join('\n');
    if (key === lastNames) return lastSetter;
    const by = new Map();
    for (const nm of names) { const f = formula(nm); if (f) by.set(nm, f); }
    lastNames = key;
    lastSetter = NONE;
    if (!by.size) return lastSetter;
    const longest = [...by.keys()].sort((a, b) => b.length - a.length).map((nm) => nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // What stands before a name is matched with it and put back: a look behind is slow in Safari.
    const re = new RegExp(`(^|[^\\w+)])(${longest.join('|')})(?![\\w+(-]|[.:][\\w(])`, 'g');
    const set = (text) => text.replace(re, (_, before, nm) => before + by.get(nm));
    // Twice: the space after one name is the one before the next.
    lastSetter = (text) => (typeof text === 'string' ? set(set(text)) : text);
    return lastSetter;
  }

  /**
   * A chart, { data, layout }, with its words gone over by `set`, a typesetter: the names of its curves and what the pointer
   * says of them, its titles and its notes, and the names along an axis of names, which keep the words they are known by
   * and are shown by the others (labelalias). A new chart with the same numbers in it: the one given stays as it is.
   */
  function printed(chart, set) {
    const each = (v) => (Array.isArray(v) && v.some((x) => typeof x === 'string') ? v.map(set) : set(v));
    const title = (t) => (t && typeof t === 'object' ? { ...t, text: set(t.text) } : set(t));
    const bar = (b) => ({ ...b, ...(b.title ? { title: title(b.title) } : {}), ...(b.ticktext ? { ticktext: each(b.ticktext) } : {}) });
    // By an axis's name, the names along it.
    const along = new Map();
    const data = chart.data.map((t) => {
      const out = { ...t };
      for (const k of ['name', 'text', 'hovertext', 'hovertemplate', 'customdata']) if (t[k]) out[k] = each(t[k]);
      if (t.colorbar) out.colorbar = bar(t.colorbar);
      if (t.marker && t.marker.colorbar) out.marker = { ...t.marker, colorbar: bar(t.marker.colorbar) };
      for (const k of ['node', 'link']) {
        if (t[k]) out[k] = { ...t[k], ...Object.fromEntries(['label', 'customdata', 'hovertemplate'].filter((w) => t[k][w]).map((w) => [w, each(t[k][w])])) };
      }
      for (const d of ['x', 'y']) {
        const axis = `${d}axis${String(t[`${d}axis`] || d).slice(1)}`;
        for (const v of Array.isArray(t[d]) ? t[d] : []) {
          if (typeof v !== 'string') continue;
          if (!along.has(axis)) along.set(axis, new Set());
          along.get(axis).add(v);
        }
      }
      return out;
    });
    const layout = { ...chart.layout };
    const axis = (a, names = []) => {
      const alias = Object.fromEntries([...names].map((nm) => [nm, set(nm)]).filter(([nm, shown]) => nm !== shown));
      return { ...a, ...(a.title ? { title: title(a.title) } : {}), ...(a.ticktext ? { ticktext: each(a.ticktext) } : {}),
        ...(Object.keys(alias).length ? { labelalias: { ...alias, ...a.labelalias } } : {}) };
    };
    for (const [k, v] of Object.entries(layout)) {
      if (!v) continue;
      if (/^[xy]axis\d*$/.test(k)) layout[k] = axis(v, along.get(k));
      else if (/^scene\d*$/.test(k)) layout[k] = { ...v, ...Object.fromEntries(['xaxis', 'yaxis', 'zaxis'].filter((a) => v[a]).map((a) => [a, axis(v[a])])) };
      else if (k === 'title') layout.title = title(v);
      else if (k === 'annotations') layout.annotations = v.map((a) => ({ ...a, ...(a.text ? { text: set(a.text) } : {}) }));
    }
    return { data, layout };
  }

  /*
    HOW A NUMBER IS WRITTEN, wherever a chart or its note says one: an amount
    to four figures (fit4 in rtm-ui-core.js), 0.001234, 25.34, 1.234e-7; what
    is a logarithm, a pH, a pe, a saturation index, with two decimals; how
    many of a thing there are with a comma for the thousands, whatever the
    browser's language is, since the page's is English. FIGURES are the same
    as the formats by which Plotly writes a number under the pointer, `along`
    that of a time or a distance.
  */
  const FIGURES = Object.freeze({ amount: '.4~g', log: '.2f', volt: '.3f', along: '.6~g' });
  // (Adding nought makes the nought of a small number below it one with no sign.)
  const inLogs = (v, decimals = 2) => (Number(v.toFixed(decimals)) + 0).toFixed(decimals);
  const count = (n) => n.toLocaleString('en');
  /** A ratio of two things, to three figures, and written out however large it is: 0.0123, 12.3, 1,110. */
  function three(v) {
    const r = Number(v.toPrecision(3));
    return r === 0 ? '0' : Math.abs(r) >= 1000 ? count(r) : r.toPrecision(3);
  }
  /** A share of something, in per cent, to three figures too: 12.3 %, 1,110 %. */
  const percent = (share) => (share !== 0 && Math.abs(share) < 1e-5 ? 'under 0.001 %' : `${three(100 * share)} %`);

  /*
    WHERE A LOG AXIS OF AMOUNTS BEGINS that nobody has said the beginning of:
    at the least that is drawn on it, but no curve is followed further down
    than DECADES powers of ten below its own highest. Oxygen that a mineral
    uses up goes from 1e-4 to 1e-56, where no digit of it means anything, and
    an axis down to there has every curve that does in its top few
    millimetres. A curve that lies low all through is seen where it lies.
  */
  const DECADES = 12;
  /** `curves`: each { hi, pos }, its highest value and its least above nought. The power of ten to begin at, or null where the least drawn will do. */
  function footOf(curves) {
    let least = Infinity;
    let foot = Infinity;
    for (const { hi, pos } of curves) {
      const [top, low] = [Math.log10(hi), Math.log10(pos)];
      if (!(pos > 0) || !Number.isFinite(top) || !Number.isFinite(low)) continue;
      least = Math.min(least, low);
      foot = Math.min(foot, Math.max(low, top - DECADES));
    }
    const at = Math.floor(foot);
    return least < at ? at : null;
  }

  return { COLOURS, GROUNDS, INKS, ROLES, colour, line, symbol, fill, field, tint, mix, shades, along, ramp, zones, share,
    formula, typesetter, printed, FIGURES, inLogs, count, three, percent, DECADES, footOf };
}));
