/* ==========================================================================
   PYLAB.HTML: A FIGURE IN WORDS

   A figure is drawn on a canvas, which is nothing to a screen reader. What
   it shows is told here, of the description the engine sends
   (graphics_base.serialize_figure), by a function that needs no page:

   PL.figureWords(fig)   { short, parts }
       short     one line, said when a command has drawn the figure:
                 "Two waves: 2 lines, sin and cos; time from 0 to 10,
                 height from -1 to 1"
       parts     the whole of it, to be read through in the figure's window:
                 for each plot its title, its axes, and of each line, each
                 set of bars, surface or image what it is called, how many
                 points it has, where it begins and ends, its lowest and its
                 highest

   A chart that is drawn from several objects (a box and its whiskers, a
   pie's wedges) is told by what it shows: the engine gives one of them the
   words for all of them, `words` with a kind of KINDS and what that kind is
   told by, and the others an empty `words` (graphics_base.in_words).
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});

  const EACH = 12;           // so many of a plot's parts, and so many bars or slices, are told one by one
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const SPANS = { y: [365.2425, 'year'], d: [1, 'day'], h: [1 / 24, 'hour'], m: [1 / 1440, 'minute'], s: [1 / 86400, 'second'] };

  const vec = (spec) => { const a = PL.figureParts.decode(spec); return a ? a.data : []; };
  const shape = (spec) => { const a = PL.figureParts.decode(spec); return a ? a.shape : [0, 0]; };

  /* Values without the dust of rounding: next to the largest of them, sin(pi)'s 1e-16 is the 0 it is drawn at. On a
     logarithmic axis the small ones are told as they are. */
  function tidy(a, log) {
    if (log) return a;
    let top = 0;
    for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > top && v !== Infinity) top = v; }
    const dust = top * 1e-13;
    let some = false;
    for (let i = 0; i < a.length && !some; i++) some = a[i] !== 0 && Math.abs(a[i]) < dust;
    return some ? a.map((v) => (Math.abs(v) < dust ? 0 : v)) : a;
  }

  // a text as it is drawn, without the marks of its markup: x^{2} is x^2, \alpha its letter
  function plain(t) {
    if (!t || t.visible === false) return '';
    const lines = Array.isArray(t.string) ? t.string : [t.string];
    return lines.map((l) => PL.figureParts.texRuns(l, t.interpreter || 'tex').map((r) => (r.shift ? `${r.shift > 0 ? '^' : '_'}${r.t}` : r.t)).join(''))
      .join(' ').replace(/\s+/g, ' ').trim();
  }

  const categories = (kind) => { try { return kind && kind.startsWith('categorical:') ? JSON.parse(kind.slice(12)).map(String) : null; } catch (e) { return null; } };

  /* A value as it is said: four figures of it; on an axis of dates or lengths of time, of angles, or of categories, as
     that. */
  function said(v, kind) {
    if (!Number.isFinite(v)) return Number.isNaN(v) ? 'no value' : v > 0 ? 'infinity' : 'minus infinity';
    const four = (x) => Number(x.toPrecision(4)) || 0;          // (never "-0")
    if (!kind) return String(four(v));
    if (kind === 'angle') return `${four(v * 180 / Math.PI)}°`;
    if (kind === 'datetime') {
      const c = PL.figureParts.civilOf(v), two = (n) => String(Math.floor(n)).padStart(2, '0');
      return `${c.d} ${MONTHS[c.m - 1]} ${c.y}${c.h || c.mi || c.s ? ` ${two(c.h)}:${two(c.mi)}${c.s ? `:${two(c.s)}` : ''}` : ''}`;
    }
    const names = categories(kind);
    if (names) return names[Math.round(v) - 1] ?? String(four(v));
    const [days, one] = SPANS[kind.split(':')[1]] || SPANS.h, n = four(v / days);
    return `${n} ${n === 1 ? one : `${one}s`}`;
  }
  const isNumber = (t) => /^-?[\d.]+(e[-+]?\d+)?°?$/.test(t);

  // the least and the greatest of the values that are numbers, and where they are; null when there are none
  function ends(a) {
    let lo = -1, hi = -1, n = 0;
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!Number.isFinite(v)) continue;
      n += 1;
      if (lo < 0 || v < a[lo]) lo = i;
      if (hi < 0 || v > a[hi]) hi = i;
    }
    return n ? { lo, hi, n } : null;
  }

  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const span = (a, kind) => { const e = ends(a); return e ? (a[e.lo] === a[e.hi] ? said(a[e.lo], kind) : `${said(a[e.lo], kind)} to ${said(a[e.hi], kind)}`) : 'no values'; };
  const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---- the parts of a plot ---- */
  /* What each kind is called, one and many; a line drawn by its markers alone is points. */
  const KINDS = {
    line: ['line'], points: ['set of points', 'sets of points'], surface: ['surface'], patch: ['filled shape'], image: ['image'], text: ['text'],
    bar: ['set of bars', 'sets of bars'], histogram: ['histogram'], area: ['area'], stair: ['staircase line'], stem: ['set of stems', 'sets of stems'],
    errorbar: ['line with error bars', 'lines with error bars'], scatter: ['set of points', 'sets of points'], bubblechart: ['set of bubbles', 'sets of bubbles'],
    contour: ['set of contour lines', 'sets of contour lines'], quiver: ['set of arrows', 'sets of arrows'], pie: ['pie'],
    // lines and bands across the whole plot (xline, yline, xregion, yregion)
    vline: ['vertical line'], hline: ['horizontal line'], vband: ['vertical band'], hband: ['horizontal band'],
    // charts of several objects, told by the engine's words
    box: ['box', 'boxes'], heatmap: ['heat map'], histogram2: ['histogram over x and y', 'histograms over x and y'], compass: ['set of arrows', 'sets of arrows'],
    confusion: ['confusion matrix', 'confusion matrices'], triangles: ['triangle mesh', 'triangle meshes'], graph: ['graph'], parallel: ['set of rows', 'sets of rows'], spy: ['matrix pattern'], wordcloud: ['word cloud'],
  };
  function kindOf(c) {
    if (c.words) return c.words.kind;
    if (c.span) return `${c.span === 'vertical' ? 'v' : 'h'}${c.type === 'line' ? 'line' : 'band'}`;
    if (c.type === 'line') return c.lineStyle === 'none' ? 'points' : 'line';
    return c.type === 'series' ? c.kind : c.type;
  }
  const called = (kind, n) => { const [one, many] = KINDS[kind] || [kind]; return count(n, one, many); };

  /* A line by its points: where it begins and ends, and its lowest and highest, each where it is. One that only rises
     or only falls has them at its ends. */
  function course(x, y, ax) {
    const n = Math.min(x.length, y.length);
    let a = -1, z = -1, up = true, down = true, seen = 0;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) continue;
      if (a < 0) a = i;
      else { if (y[i] < y[z] || x[i] < x[z]) up = false; if (y[i] > y[z] || x[i] < x[z]) down = false; }
      z = i;
      seen += 1;
    }
    if (!seen) return 'no points';
    const at = (i) => `${said(y[i], ax.ky)} at ${said(x[i], ax.kx)}`;
    const points = `${count(n, 'point')}${seen < n ? `, ${n - seen} of them without a value` : ''}`;
    if (seen === 1) return `${n === 1 ? 'one point' : points}, ${at(a)}`;
    const e = ends(y), w = ends(x);
    if (x[w.lo] === x[w.hi]) return `${points}, all at ${ax.x} ${said(x[a], ax.kx)}, ${ax.y} ${span(y, ax.ky)}`;
    if (up && down) return `${points}, level at ${said(y[a], ax.ky)} from ${said(x[a], ax.kx)} to ${said(x[z], ax.kx)}`;
    if (up || down) return `${points}, ${up ? 'rising' : 'falling'} from ${at(a)} to ${at(z)}`;
    return `${points}, from ${at(a)} to ${at(z)}; lowest ${at(e.lo)}, highest ${at(e.hi)}`;
  }

  // points that lie anywhere: how many, and between what
  const cloud = (what, ax, x, y, z) => `${what}, ${ax.x} ${span(x, ax.kx)}, ${ax.y} ${span(y, ax.ky)}${z && z.length ? `, ${ax.z} ${span(z, ax.kz)}` : ''}`;

  /* Values under names ("cats: 3") or at places ("3 at 1"), each when they are few. */
  function each(names, values, what, say) {
    const one = (i) => (isNumber(names(i)) ? `${say(values[i])} at ${names(i)}` : `${names(i)}: ${say(values[i])}`);
    if (values.length <= EACH) return Array.from(values, (v, i) => one(i)).join(', ');
    const e = ends(values);
    return e ? `${count(values.length, what)}, lowest ${say(values[e.lo])} at ${names(e.lo)}, highest ${say(values[e.hi])} at ${names(e.hi)}` : `${count(values.length, what)}, no values`;
  }

  /* A field of values over the plane by its lowest and highest, each where it is. x, y: a place for each of the
     cols columns and each of the rows, or for every value. */
  function field(v, cols, x, y, ax, say) {
    const m = ends(v);
    if (!m) return 'no values';
    if (v[m.lo] === v[m.hi]) return `level at ${say(v[m.lo])}`;
    const at = (i) => `${say(v[i])} at ${ax.x} ${said(x.length === v.length ? x[i] : x[i % cols], ax.kx)}, ${ax.y} ${said(y.length === v.length ? y[i] : y[Math.floor(i / cols)], ax.ky)}`;
    return `lowest ${at(m.lo)}; highest ${at(m.hi)}`;
  }

  /* One part of a plot, without its name: a text, or several, each a paragraph of its own. ax: { x, y, z: what the axes
     are called, kx, ky, kz: their kinds, log: which are logarithmic, names(v, key): what stands at a value of an axis }. */
  function part(c, kind, ax, partName) {
    const x = tidy(vec(c.x || c.xData), ax.log.x), y = tidy(vec(c.y || c.yData), ax.log.y), z = c.z || c.zData ? tidy(vec(c.z || c.zData), ax.log.z) : null;
    const saidY = (v) => said(v, ax.ky), saidZ = (v) => said(v, ax.kz);
    switch (kind) {
      case 'line': case 'stair': return z ? cloud(count(x.length, 'point'), ax, x, y, z) : course(x, y, ax);
      case 'errorbar': {
        const n = Math.min(x.length, y.length), [down, up, left, right] = ['yNegativeDelta', 'yPositiveDelta', 'xNegativeDelta', 'xPositiveDelta'].map((k) => vec(c[k]));
        const about = (v, a, b, k) => (a > 0 || b > 0 ? `${said(v, k)} (${said(v - (a || 0), k)} to ${said(v + (b || 0), k)})` : said(v, k));
        if (n <= EACH) return Array.from({ length: n }, (_, i) => `${about(y[i], down[i], up[i], ax.ky)} at ${about(x[i], left[i], right[i], ax.kx)}`).join(', ');
        return `${course(x, y, ax)}; error bars of ${span([...down, ...up, ...left, ...right])}`;
      }
      case 'points': case 'scatter': return cloud(count(x.length, 'point'), ax, x, y, z);
      case 'bubblechart': return `${cloud(count(x.length, 'bubble'), ax, x, y, z)}, sizes ${span(vec(c.sizeData))}`;
      case 'stem':
        if (z) return `${cloud(count(x.length, 'stem'), ax, x, y)}; ${field(z, 1, x, y, ax, saidZ)}`;
        return x.length <= EACH ? each((i) => said(x[i], ax.kx), y, 'stem', saidY) : course(x, y, ax);
      case 'area': { const top = vec(c.top), low = vec(c.bottom); return course(x, Array.from(top, (v, i) => v - (low[i] || 0)), ax); }
      case 'bar': {
        const at = c.words || !x.length ? vec(c.xs) : x, top = vec(c.top), low = vec(c.bottom), along = c.along || (c.horizontal ? 'y' : 'x');
        const values = top.length ? Array.from(top, (v, i) => v - (low[i] || 0)) : y;
        return each((i) => ax.names(at[i], along), values, 'bar', (v) => said(v, along === 'x' ? ax.ky : c.along ? ax.kz : ax.kx));
      }
      case 'histogram': {
        const e = tidy(vec(c.edges)), v = vec(c.values), m = ends(v), way = c.horizontal ? ax.ky : ax.kx;
        if (!m) return 'no values';
        const bin = (i) => `${said(e[i], way)} to ${said(e[i + 1], way)}`;
        if (v.length <= EACH) return `${count(v.length, 'bin')}, ${Array.from(v, (n, i) => `${said(n)} from ${bin(i)}`).join(', ')}`;
        return `${count(v.length, 'bin')} from ${said(e[0], way)} to ${said(e[e.length - 1], way)}, the highest ${said(v[m.hi])} from ${bin(m.hi)}`;
      }
      case 'histogram2': {
        const a = vec(c.xe), b = vec(c.ye), v = vec(c.n), m = ends(v), rows = b.length - 1;          // (a row of v for each bin along x)
        if (!m) return 'no values';
        const i = Math.floor(m.hi / rows), j = m.hi % rows;
        return `${a.length - 1} by ${rows} bins, the highest ${said(v[m.hi])}, ${ax.x} from ${said(a[i], ax.kx)} to ${said(a[i + 1], ax.kx)}, ${ax.y} from ${said(b[j], ax.ky)} to ${said(b[j + 1], ax.ky)}`;
      }
      case 'surface': {
        const [rows, cols] = shape(c.z), size = `${rows} by ${cols} points`, m = ends(z || []);
        if (m && z[m.lo] === z[m.hi] && c.c) {
          // a flat one (pcolor) is told by its colours; those of the last row and column have no face of their own
          const s = shape(c.c), v = vec(c.c), e = ends(v), whole = c.faceColor === 'flat' && s[0] === rows && s[1] === cols;
          if (s.length === 2 && e && v[e.lo] !== v[e.hi]) {
            const seen = whole ? Array.from(v, (q, i) => (i % cols === cols - 1 || i >= (rows - 1) * cols ? NaN : q)) : v;
            return `${size}, coloured by values; ${field(seen, s[1], x, y, ax, said)}`;
          }
        }
        return `${size}, ${field(z || [], cols, x, y, ax, saidZ)}`;
      }
      case 'image': { const s = shape(c.c); return `${s[0]} rows by ${s[1]} columns${c.rgb ? ', in colour' : `, values ${span(vec(c.c))}`}`; }
      case 'heatmap': case 'confusion': {
        const v = vec(c.c), [rows, cols] = shape(c.c), row = (i, word = 'row') => (isNumber(c.rows[i]) ? `${word} ${c.rows[i]}` : c.rows[i]), col = (j) => (isNumber(c.cols[j]) ? `column ${c.cols[j]}` : c.cols[j]);
        const head = `${count(rows, 'row')} by ${count(cols, 'column')}, values ${span(v)}`;
        if (rows > EACH || cols > EACH) { const m = ends(v), at = (i) => `${said(v[i])} at ${row(Math.floor(i / cols))}, ${col(i % cols)}`; return m ? `${head}; lowest ${at(m.lo)}; highest ${at(m.hi)}` : head; }
        const plainly = c.cols.every(isNumber);          // columns by number are told in their order
        return [head, ...Array.from({ length: rows }, (_, i) => `${row(i, 'Row')}: ${Array.from({ length: cols }, (q, j) => `${said(v[i * cols + j])}${plainly ? '' : ` for ${col(j)}`}`).join(', ')}`)];
      }
      case 'contour': {
        const l = vec(c.levels);
        return `${count(l.length, 'level')}${l.length ? `, ${span(l)}` : ''}${z ? `; ${field(z, shape(c.z || c.zData)[1], x, y, ax, saidZ)}` : ''}`;
      }
      case 'quiver': {
        const n = x.length, u = tidy(vec(c.uData)), v = tidy(vec(c.vData)), w = z ? tidy(vec(c.wData)) : null, by = (i) => [u[i], v[i], ...(w ? [w[i]] : [])];
        if (n <= EACH) return `${count(n, 'arrow')}: ${Array.from({ length: n }, (_, i) => `at ${[said(x[i], ax.kx), said(y[i], ax.ky), ...(z ? [saidZ(z[i])] : [])].join(', ')} by ${by(i).map((q) => said(q)).join(', ')}`).join('; ')}`;
        const long = Array.from({ length: n }, (_, i) => Math.hypot(...by(i))), m = ends(long);
        return `${cloud(count(n, 'arrow'), ax, x, y, z)}${m ? `; the longest ${said(long[m.hi])} at ${ax.x} ${said(x[m.hi], ax.kx)}, ${ax.y} ${said(y[m.hi], ax.ky)}` : ''}`;
      }
      case 'compass': { const a = vec(c.angles); return each((i) => said(a[i], 'angle'), vec(c.lengths), 'arrow', (v) => said(v)); }
      case 'pie': {
        const l = c.labels || [], own = (t) => t && !/^\s*[<\d.]+\s*%?\s*$/.test(t);          // a label that is a name, not the part's own figure
        const f = Array.from(vec(c.frac), (v) => Math.round(v * 1000) / 10);
        return each((i) => (own(l[i]) ? String(l[i]) : partName(i) || `part ${i + 1}`), f, 'part', (v) => `${v} %`);
      }
      case 'box': {
        const [lo, q1, med, q3, hi] = Array.from(vec(c.stats), (v) => said(v, c.horizontal ? ax.kx : ax.ky)), place = ax.names(c.at, c.horizontal ? 'y' : 'x');
        return `${isNumber(place) ? `at ${place}` : place}, ${count(c.n, 'value')}, median ${med}, the middle half from ${q1} to ${q3}, whiskers from ${lo} to ${hi}${c.beyond ? `, ${count(c.beyond, 'value')} beyond them` : ''}`;
      }
      case 'graph': {
        const s = vec(c.s), t = vec(c.t), l = c.labels || [], name = (i) => c.names[i], word = c.directed ? 'to' : 'with';
        const nodes = `${count(c.nodes, 'node')}${c.named && c.nodes <= EACH ? ` (${list(c.names)})` : ''}`;
        if (!s.length) return `${nodes}, no edges`;
        const some = Array.from(s.slice(0, 2 * EACH), (a, i) => `${name(a)} ${word} ${name(t[i])}${l[i] ? ` (${l[i]})` : ''}`);
        return `${nodes}, ${count(s.length, 'edge')}: ${some.join(', ')}${s.length > some.length ? ` and ${s.length - some.length} more` : ''}`;
      }
      case 'parallel': {
        const v = vec(c.data), cols = shape(c.data)[1], name = (j) => { const t = String(c.labels[j] ?? j + 1); return isNumber(t) ? `column ${t}` : t; };
        const one = (j) => `${name(j)} ${span(Array.from({ length: c.n }, (_, i) => v[i * cols + j]))}`;
        return `${count(c.n, 'row')}, ${Array.from({ length: Math.min(cols, 2 * EACH) }, (_, j) => one(j)).join(', ')}${cols > 2 * EACH ? ` and ${cols - 2 * EACH} more columns` : ''}`;
      }
      case 'spy': return `${c.rows} by ${c.cols}, ${count(c.n, 'element')} that ${c.n === 1 ? 'is' : 'are'} not zero`;
      case 'wordcloud': {
        const v = vec(c.values), some = c.labels.slice(0, EACH).map((t, i) => `${t} ${said(v[i])}`).join(', ');
        return `${count(c.labels.length, 'word')}${c.labels.length > EACH ? ', the largest' : ''}: ${some}`;
      }
      case 'vline': case 'hline': {
        const label = [].concat(c.label || []).join(' ');
        return `${kind === 'vline' ? `at ${ax.x} ${said(x[0], ax.kx)}` : `at ${ax.y} ${said(y[0], ax.ky)}`}${label ? `, marked “${plain({ string: label, interpreter: c.interpreter })}”` : ''}`;
      }
      case 'vband': return `${ax.x} ${span(x, ax.kx)}`;
      case 'hband': return `${ax.y} ${span(y, ax.ky)}`;
      case 'patch': case 'triangles': {
        const v = c.vertices ? vec(c.vertices) : null, w = v ? shape(c.vertices)[1] : 0, col = (j) => tidy(Array.from({ length: v.length / w }, (_, i) => v[i * w + j]));
        const s = shape(c.x), many = c.faces ? shape(c.faces)[0] : s.length > 1 && s[0] > 1 ? s[1] : 1;
        const what = kind === 'triangles' ? count(many, 'triangle') : many > 1 ? `${many} faces` : count(v ? v.length / w : x.length, 'corner');
        return cloud(what, ax, v ? col(0) : x, v ? col(1) : y, w > 2 ? col(2) : z);
      }
      case 'text': return `“${plain(c)}”${(c.units || 'data') === 'data' && c.position ? ` at ${ax.x} ${said(c.position[0], ax.kx)}, ${ax.y} ${said(c.position[1], ax.ky)}` : ''}`;
      default: return x.length ? cloud(count(x.length, 'point'), ax, x, y, z) : '';
    }
  }

  /* ---- a plot ---- */
  /* What stands at places of an axis: its categories, or the names a program has given its ticks, [[place, name], …];
     null when what stands at the ticks is their own numbers. */
  function tickNames(ax, key) {
    const names = categories(ax[`${key}kind`]);
    if (names) return names.map((n, i) => [i + 1, n]);
    const words = ax[`${key}ticklabel`], ticks = ax[`${key}tick`];
    if (!words || !words.length) return null;
    const all = (ticks || words.map((w, i) => i + 1)).map((t, i) => [t, plain({ string: words[i % words.length] ?? '', interpreter: ax.tickLabelInterpreter })]);
    return all.some(([t, w]) => w && Number(w) !== t) ? all : null;
  }

  function plot(ax, names, bars = []) {
    const shown = ax.children.filter((c) => c.visible !== false && c.type !== 'light' && !(c.words && !c.words.kind) && !(c.type === 'text' && !plain(c)));
    const by = new Map();
    for (const c of shown) { const k = kindOf(c); by.set(k, [...(by.get(k) || []), c.words ? { ...c, ...c.words } : c]); }
    const only = (...kinds) => by.size > 0 && [...by.keys()].every((k) => k === 'text' || kinds.includes(k));
    const title = [plain(ax.title), plain(ax.subtitle)].filter(Boolean).join(', ');
    const polar = ax.kind === 'polar';
    // seen straight from above (every 2-D plot is), the third axis is not there to see
    const above = !ax.view || (ax.view[1] === 90 && ax.view[0] % 90 === 0);
    const word = polar ? ['angle', 'radius', 'z'] : ax.geo ? ['longitude', 'latitude', 'z'] : ['x', 'y', 'z'];
    const axis = (i) => plain(ax[`${'xyz'[i]}label`]) || word[i];
    const kinds = { x: polar ? 'angle' : ax.xkind, y: ax.ykind, z: ax.zkind };
    const at = { x: tickNames(ax, 'x'), y: tickNames(ax, 'y'), z: tickNames(ax, 'z') };
    const name = (v, key) => { const t = (at[key] || []).find(([p]) => Math.abs(p - v) < 1e-9); return t && t[1] ? t[1] : said(v, kinds[key]); };
    // an axis: between what it runs or, where names stand along it, which they are
    const range = (i) => {
      const key = 'xyz'[i], lim = ax[`${key}lim`];
      if (!lim || lim.length < 2) return '';
      const there = (at[key] || []).filter(([p, w]) => w && p >= lim[0] && p <= lim[1]).map(([, w]) => w);
      if (there.length) return `${axis(i)}: ${there.length <= 2 * EACH ? list(there) : `${there.length} names, from ${there[0]} to ${there[there.length - 1]}`}`;
      return `${axis(i)} from ${said(lim[0], kinds[key])} to ${said(lim[1], kinds[key])}${ax[`${key}scale`] === 'log' ? ', logarithmic' : ''}`;
    };
    // (a pie, a matrix' pattern, a cloud of words, a graph and rows across coordinates: their axes measure nothing)
    const bare = ax.visible === false || polar || only('pie', 'spy', 'wordcloud', 'graph', 'parallel');
    // (a heat map's rows and columns are counted, not measured)
    const ranges = bare ? [] : [0, 1, ...(above ? [] : [2])].filter((i) => !only('heatmap', 'confusion') || at['xyz'[i]]).map(range).filter(Boolean);
    // (texts on a plot are told of last, and not counted in the one line)
    const kindsHere = [...by.keys()].sort((a, b) => (a === 'text') - (b === 'text'));
    // (a pie's first wedge bears its own name, not the pie's)
    const nameOf = (c) => { const n = names.get(c.id) || (c.words && c.words.name) || (c.words && c.words.kind === 'pie' ? '' : c.displayName) || ''; return n ? plain({ string: n }) : ''; };
    const what = kindsHere.filter((k) => k !== 'text' || by.size === 1).map((k) => {
      const all = by.get(k), named = all.map(nameOf).filter(Boolean);
      return called(k, all.length) + (named.length === all.length && all.length <= EACH ? `, ${list(named)}` : '');
    });
    const where = { x: axis(0), y: axis(1), z: axis(2), kx: kinds.x, ky: kinds.y, kz: kinds.z, names: name, log: { x: ax.xscale === 'log', y: ax.yscale === 'log', z: ax.zscale === 'log' } };
    const told = kindsHere.flatMap((k) => by.get(k).slice(0, EACH).flatMap((c, i, all) => {
      const own = nameOf(c), type = upper((KINDS[k] || [k])[0]);
      const n = own && !isNumber(own) ? own : own || all.length > 1 ? `${type} ${own || i + 1}` : type;
      const [first, ...more] = [].concat(part(c, k, where, (j) => plain({ string: names.get(`${c.id}.${j + 1}`) || '' })));
      return [`${n}: ${first}.`, ...more.map((t) => `${t}.`)];
    }).concat(by.get(k).length > EACH ? [`And ${called(k, by.get(k).length - EACH)} more.`] : []));
    if (what.length && polar) what.push('around the origin');
    // what a colour bar beside it says of its colours
    const colours = bars.filter((b) => b.visible !== false && ax.clim).map((b) => `Colours: ${plain(b.label) ? `${plain(b.label)} ` : ''}from ${said(ax.clim[0])} to ${said(ax.clim[1])}`);
    return { title, what: what.length ? what.join(', ') : 'nothing drawn', ranges, colours, told, right: ax.yy && ax.yy.right };
  }

  /* ---- a figure ---- */
  // what is drawn, after the titles it stands under
  const lead = (titles, what) => { const t = titles.filter(Boolean); return t.length ? `${t.join(': ')}: ${what}` : upper(what); };

  function figureWords(fig) {
    // a waitbar: its message and how far it has come
    if (fig.progress != null) return { short: `${(fig.axes[0] && plain(fig.axes[0].title)) || 'Progress'}: ${Math.round(fig.progress)} %`, parts: [] };
    const names = new Map();
    for (const l of fig.legends || []) for (const e of l.entries || []) if (e.name) names.set(e.id, e.name);
    // (axes out of sight with nothing in them only hold a place, as plotmatrix's large ones)
    const plots = (fig.axes || []).filter((ax) => ax.visible !== false || ax.children.length || plain(ax.title)).map((ax) => plot(ax, names, (fig.colorbars || []).filter((b) => b.axes === ax.id)));
    const parts = [];
    const head = plain(fig.sgtitle);
    if (head) parts.push(`${head}.`);
    plots.forEach((p, i) => {
      const n = plots.length > 1 ? `Plot ${i + 1} of ${plots.length}` : '';
      parts.push(`${lead([n, p.title], p.what)}.`);
      if (p.ranges.length) parts.push(`${p.ranges.length > 1 ? 'Axes' : 'Axis'}: ${p.ranges.join('; ')}.`);
      parts.push(...p.colours.map((t) => `${t}.`), ...p.told);
      if (p.right) {
        const r = plot(p.right, names);
        parts.push(`Against the axis on the right${r.ranges[1] ? `, ${r.ranges[1]}` : ''}: ${r.what}.`, ...r.told);
      }
    });
    for (const a of fig.annotations || []) { const t = plain({ string: a.string || '', interpreter: a.interpreter }); if (t) parts.push(`Text: “${t}”.`); }
    // (read right after the window's name, "Figure 1": not one number after another)
    if (/^\d/.test(parts[0])) parts[0] = `Drawn: ${parts[0]}`;
    let short;
    if (!plots.length) short = '';
    else if (plots.length === 1) {
      const p = plots[0], r = p.right ? plot(p.right, names) : null, ranges = [...p.ranges, ...(r && r.ranges[1] ? [r.ranges[1]] : [])];
      const lines = `${p.what}${r ? `, and ${r.what} against the axis on the right` : ''}`;
      short = lead([head, p.title], lines) + (ranges.length ? `; ${ranges.join(ranges.some((t) => t.includes(': ')) ? '; ' : ', ')}` : '');
    } else short = `${head ? `${head}: ` : ''}${plots.length} plots${plots.length <= EACH ? `: ${plots.map((p) => p.title || p.what).join('; ')}` : ''}`;
    return { short, parts };
  }

  PL.figureWords = figureWords;
})(window);
