/* ==========================================================================
   ENSDF.HTML: THE DECAY SCHEME DRAWN

   A decay data set put together by KVOT_ENSDF_SCHEME, drawn the way the
   Nuclear Data Sheets draw one: the parent at the top, a line down from it
   with an arrow into every level its decays land on, the share beside each,
   and the levels of the daughter with the gamma rays between them. The
   daughter of a beta-minus decay stands to the right of its parent, that of
   an electron capture or an alpha decay to the left, so that a nuclide that
   goes both ways can have both in one drawing. An isomeric transition has no
   other nuclide to come from: the isomer is the highest of the levels.
   What decays need not be one state of a nuclide: two of them may have been
   measured together, and then stand at the top together.

   Levels are spaced to be read, not to scale: in proportion to their
   energies, but never closer than a line of text. The gamma rays that leave
   the highest level stand to the left and those of the next beside them, so
   that no label lies on an arrow: a ray's label leans up from the level it
   leaves, over the empty ends of the levels above.

   For the keyboard the levels and the rays are one stop: up and down go from
   level to level, left and right from ray to ray, and from a ray up and down
   go to the level it leaves and the one it ends in. What has the keyboard is
   picked out as what the pointer is on.

   SVG, as the chain is. One global: KVOT_ENSDF_SCHEME_SVG.
   ========================================================================== */
/* global KVOT_ENSDF, KVOT_ENSDF_CORE, KVOT_ENSDF_DOM, KVOT_ENSDF_SCHEME */
(function () {
  'use strict';

  const P = KVOT_ENSDF;
  const C = KVOT_ENSDF_CORE;
  const S = KVOT_ENSDF_SCHEME;
  const DOM = KVOT_ENSDF_DOM;
  const { el, richText, textWidth, energyText } = DOM;

  /* font: every label's; name: a nuclide's; row: the least distance between
     two levels; spread: the height their energies share out between them;
     ray: from one gamma ray to the next, and group between those of two
     levels; least: the shortest level line; spin: the widest Jπ written out. */
  const G = { font: 10.5, name: 17, pad: 14, row: 17, spread: 250, ray: 17, group: 9, least: 110, spin: 84, gap: 9 };
  /* How a ray's label leans. */
  const LEAN = 60;
  const SIN = Math.sin((LEAN * Math.PI) / 180), COS = Math.cos((LEAN * Math.PI) / 180);

  const f1 = (v) => Math.round(v * 10) / 10;

  /** A value of the file short enough for a drawing: four figures, a power of ten where it is small; "" for none. */
  function short(value, unc) {
    const v = P.num(value === undefined || value === null ? '' : String(value));
    if (!Number.isFinite(v)) return '';
    const a = Math.abs(v);
    /* Nought with its own decimals, "0.000": less than they show, and not none. */
    const t = !a ? String(value).trim() : a < 1e-3 || a >= 1e5 ? C.expText(v.toExponential(1).replace(/\.0e/, 'e')) : String(+v.toPrecision(4));
    const q = C.valueParts(String(value), unc).q;
    return q ? `${q} ${t}` : t;
  }

  /* A text cut to a width, with the rest of it dots. */
  function fit(text, size, room) {
    if (textWidth(text, size) <= room) return text;
    let t = text;
    while (t && textWidth(`${t}…`, size) > room) t = t.slice(0, -1);
    return `${t}…`;
  }

  /** What a decay's arrow into a level says, a column each: the heads, and the texts for one feed. */
  const COLUMNS = {
    b: { heads: ['E max', 'Iβ⁻ (%)', 'log ft'], of: (f, b, l) => [Number.isFinite(b.q) && !l.off ? String(+(b.q - l.e).toPrecision(5)) : energyText(f.row[0]), short(f.row[3], f.row[4]), C.expText(f.row[6] || '')] },
    ec: { heads: ['Iβ⁺ (%)', 'Iε (%)', 'log ft'], of: (f) => [short(f.row[1], f.row[2]), short(f.row[3], f.row[4]), C.expText(f.row[7] || '')] },
    a: { heads: ['Eα', 'Iα (%)', 'HF'], of: (f) => [energyText(f.row[0]), short(f.row[2], f.row[3]), C.expText(f.row[5] || '')] },
    p: { heads: ['particle', 'I (%)'], of: (f) => [{ N: 'n', P: 'p', A: 'α', D: 'd', T: 't' }[f.row[0]] || f.row[0], short(f.row[3], f.row[4])] },
  };

  /* The half-life beside a level, and the name of the one that is a state of its own. */
  function lifeOf(l, b) {
    const st = l.k >= 0 && b.nuc && b.nuc.s ? b.nuc.s[l.k] : null;
    if (st) return st.st ? 'stable' : C.halfLifeText(st);
    return l.t ? (/^STABLE/i.test(l.t) ? 'stable' : C.halfLifeText({ t: l.t, dt: l.dt })) : '';
  }

  /*
    One daughter and what is seen in it: where its levels and rays stand,
    from the start of its level lines across and from its highest level down.
  */
  function arrange(b) {
    const s = b.scheme;
    const rows = b.view.levels.slice().reverse().map((i) => ({ i, l: s.levels[i] }));
    const span = Math.max(1e-6, rows[0].l.e - rows[rows.length - 1].l.e);
    const spread = Math.min(G.spread, 64 * (rows.length - 1));
    let y = 0;
    rows.forEach((r, n) => {
      if (n) y += Math.max(G.row, (spread * (rows[n - 1].l.e - r.l.e)) / span);
      r.y = y;
      r.j = fit(r.l.j, G.font, G.spin);
      r.e = energyText(r.l.text);
      r.life = lifeOf(r.l, b);
      r.name = r.l.k > 0 && b.nuc ? C.plainName(b.z, b.a, r.l.k, b.nuc) : '';
    });
    const yOf = new Map(rows.map((r) => [r.i, r.y]));
    const spins = Math.max(14, ...rows.map((r) => textWidth(r.j, G.font)));
    const strongest = Math.max(0, ...s.rays.map((r) => (r.i > 0 ? r.i : 0)));
    const take = new Set(b.view.rays);
    const rays = [];
    let x = spins + 14;
    for (const r of rows) {
      const own = r.l.out.filter((i) => take.has(i)).sort((p, q) => s.rays[p].e - s.rays[q].e);
      for (const i of own) {
        const ray = s.rays[i];
        const e = energyText(ray.row[0]), v = short(ray.row[2], ray.row[3]);
        rays.push({
          i, x, y0: r.y, y1: yOf.get(ray.to), e, v,
          w: textWidth(e, G.font) + (v ? 5 + textWidth(v, G.font) : 0),
          /* How strong it is beside the strongest of the data set: 0 weak, 1, 2; -1 where the file gives no intensity. */
          rank: !(ray.i > 0) ? -1 : ray.i >= 0.1 * strongest ? 2 : ray.i >= 0.01 * strongest ? 1 : 0,
        });
        x += G.ray;
      }
      if (own.length) x += G.group;
    }
    /* A level's line is drawn as far as the last ray that leaves it or ends in it; the lowest's, all the way. */
    const last = rows[rows.length - 1];
    const right = Math.max(G.least, ...rays.map((r) => r.x + 10), ...rays.map((r) => r.x + 8 + r.w * COS));
    for (const r of rows) r.x1 = r === last ? right : Math.max(spins + 10, ...rays.filter((q) => q.y0 === r.y || q.y1 === r.y).map((q) => q.x + 8));
    const eW = Math.max(textWidth('keV', G.font), ...rows.map((r) => textWidth(r.e, G.font)));
    const lifeW = Math.max(...rows.map((r) => textWidth(r.life, G.font) + (r.name ? 6 + textWidth(r.name, G.font, true) : 0)));

    /* The feeds: a column for the energy, one for the share, one for the comparative half-life or hindrance. */
    const kind = s.feeds.length ? s.feeds[0].kind : null;
    const spec = COLUMNS[kind];
    const cells = new Map();
    let cols = [];
    if (spec) {
      for (const r of rows) {
        const own = r.l.feeds.map((i) => s.feeds[i]);
        if (!own.length) continue;
        const f = own.reduce((p, q) => ((q.i || 0) > (p.i || 0) ? q : p));
        const texts = spec.of(f, b, r.l);
        if (own.length > 1 && kind === 'p') texts[0] = `${own.length} ${texts[0]}`;
        cells.set(r.i, texts);
      }
      /* A column nothing is in -- no β⁺ below its threshold -- is not drawn. */
      cols = spec.heads.map((head, n) => ({ head, n, w: Math.max(...[...cells.values()].map((t) => textWidth(t[n], G.font))) }))
        .filter((c) => c.w > 0)
        .map((c) => ({ ...c, w: Math.max(c.w, textWidth(c.head, G.font)) }));
    }
    return {
      rows, rays, spins, right, eX: right + 6, lifeX: right + 6 + eW + G.gap,
      width: right + 6 + eW + (lifeW ? G.gap + lifeW : 0),
      rise: Math.max(30, ...rays.map((r) => r.w * SIN + 12 - r.y0)),
      height: last.y + 26,
      cells, cols, feedW: b.side === 'own' ? 0 : Math.max(90, cols.reduce((t, c) => t + c.w + G.gap, 0) + 16, textWidth(headOf(b)[0], G.font + 1, true) + 14, textWidth(headOf(b)[1], G.font) + 14),
    };
  }

  /* What stands by the line down from the parent: how it decays and how much of it does, and the energy there is. */
  function headOf(b) {
    const share = Number.isFinite(b.pct) ? ` ${C.pctText(b.pct)}` : '';
    return [`${C.modeText(b.mode)}${share}`, Number.isFinite(b.q) ? `Q ${String(+b.q.toPrecision(7))} keV` : ''];
  }

  /**
   * How wide the drawing of these decays comes out at its own size: what the
   * page asks before it draws two side by side.
   *
   * @param {Array} blocks - as render() takes them
   */
  function widthOf(blocks) {
    return 2 * G.pad + blocks.reduce((t, b) => { const L = arrange(b); return t + L.width + L.feedW + 14; }, 0);
  }

  function colours(bg) {
    const v = DOM.cssVar, theme = DOM.theme();
    return {
      bg: bg || v('--bg-primary', '#ffffff'), ink: v('--text-primary', '#161b22'), line: v('--text-secondary', '#454e59'),
      muted: v('--text-muted', '#5d6773'), grid: v('--border-color', '#dbe0e6'), strong: v('--nz-select', '#b4533f'),
      link: v('--link-color', '#a5432f'), mode: C.PALETTE[theme].mode,
    };
  }

  /**
   * Draw one or two decays of a state.
   *
   * @param {SVGElement} svg
   * @param {{z, a, k, nuc, as}} parent - the state that decays, nuc its entry
   *   in the summary; as: {name, spin, level, life} to stand for it where it is
   *   not that state by itself (ensdf-scheme.js whose()), or null
   * @param {Array<Object>} blocks - at most one with side 'left' and one with
   *   'right', or one with 'own' for an isomeric transition: {side, rad, pct,
   *   q, z, a, nuc, scheme, view}: the data set and its share of the decays (%),
   *   the energy there is for it (keV), the daughter, and what
   *   ensdf-scheme.js's scheme() and shown() make of it
   * @param {Object} [opt] - bg: the colour of what the drawing stands on, so that
   *   it has no edge; caption: lines of text for the foot; still: a drawing
   *   for a file, with nothing in it to press; label(what): a ray {block, ray}
   *   or a level {block, level} in words; onPick(state): a nuclide's name was
   *   pressed; onPoint(what, at): the pointer or the keyboard is on a ray or a
   *   level, or, with null, on neither; at is where, {clientX, clientY};
   *   onPress(what, at): one of them, or with null none, was pressed
   * @returns {{width: number, height: number, mark: function(Object|null), hold: function(Object|null)}}
   *   mark picks out a ray with those that can come in one decay with it, or a
   *   level with the rays at it, and null lets go; hold says which is kept
   *   picked out
   */
  function render(svg, parent, blocks, opt = {}) {
    if (drawings.has(svg)) drawings.get(svg).abort();
    drawings.set(svg, new AbortController());
    svg.replaceChildren();
    svg.classList.remove('picking');
    const col = colours(opt.bg);
    const laid = blocks.map((b) => ({ b, L: arrange(b) }));
    const left = laid.find((p) => p.b.side === 'left'), right = laid.find((p) => p.b.side === 'right'), own = laid.find((p) => p.b.side === 'own');
    const st = parent.nuc && parent.nuc.s ? parent.nuc.s[parent.k] : null;
    const { name: nm, spin, level, life } = parent.as || {
      name: C.plainName(parent.z, parent.a, parent.k, parent.nuc), spin: (st && st.j) || '',
      level: parent.k > 0 && st ? `${energyText(st.e)} keV` : '', life: st ? (st.st ? 'stable' : C.halfLifeText(st)) : '',
    };

    /* Across: the left daughter, the lines down to it, the parent over them, the lines to the right one, and that. */
    let x = G.pad;
    const words = Math.max(textWidth(nm, G.name, true), textWidth(spin, G.font) + textWidth(level, G.font) + textWidth(life, G.font) + 34);
    let line = null, busL = 0, busR = 0;
    /* A level's own transition has no line to stand on that says where it starts, unless it is a state with a name. */
    const from = own && parent.as && level ? ` from ${level}` : '';
    if (own) { own.x = x; x += Math.max(own.L.width, textWidth(nm, G.name, true) + 10 + textWidth(headOf(own.b)[0] + from, G.font)); }
    if (left) { left.x = x; x += left.L.width + 6; left.feedX = x; x += left.L.feedW; busL = x; }
    if (left || right) {
      const start = left ? left.feedX : x;
      if (right) {
        busR = left ? x + 12 : x + Math.max(0, words - right.L.feedW + 8);
        right.feedX = busR;
        right.x = busR + right.L.feedW;
        line = { x0: start, x1: right.x - 10 };
        if (line.x1 - line.x0 < words) { const more = words - (line.x1 - line.x0); right.x += more; right.feedX += more; busR += more; line.x1 += more; }
        x = right.x + right.L.width;
      } else {
        line = { x0: start, x1: Math.max(busL + 6, start + words) };
        x = line.x1;
      }
    }

    /* Down: the parent's name and line, what its decays are, and the levels, their labels' room above them. */
    const nameY = G.pad + 14;
    const lineY = own ? nameY : nameY + 25;
    for (const p of laid) p.y = p === own ? lineY + 6 + p.L.rise : Math.max(lineY + 62, G.pad + p.L.rise);
    const foot = Math.max(...laid.map((p) => p.y + p.L.height));
    const caption = opt.caption || [];
    const width = Math.ceil(Math.max(x + G.pad, 2 * G.pad + Math.max(0, ...caption.map((t) => textWidth(t, 9.5)))));
    const height = Math.ceil(foot + G.pad + caption.length * 13);

    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('font-family', DOM.FONT);
    svg.setAttribute('font-size', G.font);
    const ground = el('rect', { x: 0, y: 0, width, height, fill: col.bg }, svg);
    if (!opt.still) ground.addEventListener('click', (ev) => { if (opt.onPress) opt.onPress(null, ev); });
    const put = (g, tx, ty, text, attrs) => richText(el('text', { x: f1(tx), y: f1(ty), fill: col.ink, ...attrs }, g), text, (attrs && attrs['font-size']) || G.font);
    /* A nuclide's name, to press. */
    const name = (g, tx, ty, text, size, state, anchor) => {
      /* The ink on the group as well: a line under the name takes its colour from there. */
      const n = el('g', { class: 'nz-node nz-scheme-name', fill: col.ink }, g);
      put(n, tx, ty, text, { 'font-size': size, 'font-weight': 700, 'text-anchor': anchor });
      if (opt.still) return;
      for (const [k, v] of [['tabindex', 0], ['role', 'button'], ['aria-label', C.name(state.z, state.a, state.k, state.nuc).long]]) n.setAttribute(k, v);
      const go = (ev) => { ev.stopPropagation(); if (opt.onPick) opt.onPick(state); };
      n.addEventListener('click', go);
      n.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(ev); } });
    };

    const top = el('g', { class: 'nz-scheme-parent' }, svg);
    if (line) {
      const mid = (line.x0 + line.x1) / 2;
      put(top, mid, nameY, nm, { 'font-size': G.name, 'font-weight': 700, 'text-anchor': 'middle' });
      if (spin) put(top, line.x0 + 2, lineY - 5, spin);
      if (level) put(top, line.x0 + 2 + (spin ? textWidth(spin, G.font) + 10 : 0), lineY - 5, level, { fill: col.line });
      if (life) put(top, line.x1 - 2, lineY - 5, life, { 'text-anchor': 'end' });
      el('path', { d: `M${f1(line.x0)},${lineY} H${f1(line.x1)}`, stroke: col.ink, 'stroke-width': 2.4 }, top);
    } else {
      put(top, G.pad, nameY, nm, { 'font-size': G.name, 'font-weight': 700 });
      put(top, G.pad + textWidth(nm, G.name, true) + 10, nameY, headOf(own.b)[0] + from, { fill: col.line });
    }

    const parts = laid.map((p, bi) => ({ bi, ...block(svg, p, bi, { col, put, name, bus: p === left ? busL : busR, lineY, opt }) }));
    if (!opt.still) setupKeys(svg, laid, parts, opt);

    caption.forEach((t, i) => put(svg, G.pad, foot + G.pad + i * 13 - 2, t, { 'font-size': 9.5, fill: col.muted }));

    function mark(what) {
      svg.classList.toggle('picking', !!what);
      for (const { bi, rays, rows } of parts) {
        const s = blocks[bi].scheme;
        const on = new Set(), hot = new Set(), at = new Set();
        if (what && what.block === bi && what.ray !== undefined) {
          const c = S.cascade(s, what.ray);
          hot.add(what.ray);
          for (const i of [...c.before, ...c.after]) on.add(i);
          for (const i of [what.ray, ...on]) { at.add(s.rays[i].from); at.add(s.rays[i].to); }
        } else if (what && what.block === bi) {
          at.add(what.level);
          for (const i of [...s.levels[what.level].out, ...s.levels[what.level].in]) on.add(i);
        }
        for (const [i, g] of rays) { g.classList.toggle('on', on.has(i) || hot.has(i)); g.classList.toggle('hot', hot.has(i)); }
        for (const [i, g] of rows) g.classList.toggle('on', at.has(i));
      }
    }
    const same = (p, q) => !!p && !!q && p.block === q.block && p.ray === q.ray && p.level === q.level;
    function hold(what) {
      for (const { bi, rays, rows } of parts) {
        for (const [i, g] of rays) g.setAttribute('aria-pressed', String(same(what, { block: bi, ray: i })));
        for (const [i, g] of rows) g.setAttribute('aria-pressed', String(same(what, { block: bi, level: i })));
      }
    }
    if (!opt.still) hold(null);
    return { width, height, mark, hold };
  }

  /* The levels and the rays for the keyboard: which of them the Tab key comes to, and the ways between them. */
  function setupKeys(svg, laid, parts, opt) {
    const stops = [];        // {g, what, level: {bi, n} or ray: {bi, i, x}}
    laid.forEach(({ L }, bi) => {
      L.rows.forEach((r, n) => stops.push({ g: parts[bi].rows.get(r.i), what: { block: bi, level: r.i }, bi, n }));
      L.rays.forEach((r) => stops.push({ g: parts[bi].rays.get(r.i), what: { block: bi, ray: r.i }, bi, ray: r }));
    });
    const only = (to) => { for (const s of stops) s.g.setAttribute('tabindex', s === to ? 0 : -1); };
    const rays = stops.filter((s) => s.ray);
    const level = (bi, i) => stops.find((s) => !s.ray && s.bi === bi && s.what.level === i);
    const nth = (bi, n) => stops.find((s) => !s.ray && s.bi === bi && s.n === n);
    only(nth(0, 0));
    /* From a level, the rays that leave it; from one that none leaves, those that come to it. */
    const beside = (s, way) => {
      const l = laid[s.bi].b.scheme.levels[s.what.level];
      const own = rays.filter((r) => r.bi === s.bi && l.out.includes(r.what.ray)), into = rays.filter((r) => r.bi === s.bi && l.in.includes(r.what.ray));
      const of = own.length ? own : into;
      return of[way > 0 ? 0 : of.length - 1];
    };
    const next = (s, key) => {
      if (key === 'Home') return nth(0, 0);
      if (key === 'End') return stops.filter((x) => !x.ray && x.bi === laid.length - 1).pop();
      const way = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1, across = key === 'ArrowRight' || key === 'ArrowLeft';
      if (s.ray) {
        if (across) return rays[rays.indexOf(s) + way];
        const r = laid[s.bi].b.scheme.rays[s.what.ray];
        return level(s.bi, way > 0 ? r.to : r.from);
      }
      return across ? beside(s, way) : nth(s.bi, s.n + way);
    };
    const place = (g) => { const r = g.getBoundingClientRect(); return { clientX: Math.min(r.right, window.innerWidth - 40), clientY: r.top + Math.min(r.height, 40) }; };
    svg.addEventListener('focusin', (ev) => {
      const s = stops.find((x) => x.g === ev.target);
      if (!s) return;
      only(s);
      if (opt.onPoint && s.g.matches(':focus-visible')) opt.onPoint(s.what, place(s.g));
    }, { signal: signalOf(svg) });
    svg.addEventListener('focusout', (ev) => { if (opt.onPoint && stops.some((x) => x.g === ev.target)) opt.onPoint(null, { clientX: 0, clientY: 0 }); }, { signal: signalOf(svg) });
    svg.addEventListener('keydown', (ev) => {
      const s = stops.find((x) => x.g === ev.target);
      if (!s || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'Enter' || ev.key === ' ') { if (opt.onPress) opt.onPress(s.what, place(s.g)); }
      else if (/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(ev.key)) {
        const to = next(s, ev.key);
        if (to) { to.g.focus({ preventScroll: true }); to.g.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      } else return;
      ev.preventDefault();
    }, { signal: signalOf(svg) });
  }
  /* What was listened for in the drawing before this one is let go of with it. */
  const drawings = new WeakMap();
  const signalOf = (svg) => drawings.get(svg).signal;

  /* One daughter drawn at its place: its levels, what feeds them, its rays. */
  function block(svg, p, bi, o) {
    const { b, L } = p;
    const { col, put, opt } = o;
    const g = el('g', { transform: `translate(${f1(p.x)} ${f1(p.y)})` }, svg);
    const guides = el('g', { stroke: col.grid, 'stroke-width': 1 }, g);
    const rowsG = el('g', {}, g), raysG = el('g', {}, g);
    const point = (e, what) => {
      if (opt.still) return;
      e.setAttribute('role', 'button');
      if (opt.label) e.setAttribute('aria-label', opt.label(what));
      e.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch' && opt.onPoint) opt.onPoint(what, ev); });
      e.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch' && opt.onPoint) opt.onPoint(null, ev); });
      e.addEventListener('click', (ev) => { if (opt.onPress) opt.onPress(what, ev); });
    };

    put(g, 2, -17, 'Jπ', { fill: col.muted });
    put(g, L.eX, -17, 'keV', { fill: col.muted });
    if (L.width > L.lifeX) put(g, L.lifeX, -17, 'T½', { fill: col.muted });
    const rows = new Map();
    const lowest = L.rows[L.rows.length - 1];
    for (const r of L.rows) {
      const lives = r === lowest || r.l.k > 0;
      const row = el('g', { class: 'nz-scheme-level' }, rowsG);
      if (r.x1 < L.right) el('path', { d: `M${f1(r.x1)},${f1(r.y)} H${f1(L.right)}` }, guides);
      el('path', { d: `M0,${f1(r.y)} H${f1(r.x1)}`, stroke: col.ink, 'stroke-width': r === lowest ? 2.4 : lives ? 2 : 1.2 }, row);
      if (r.j) put(row, 2, r.y - 3, r.j);
      put(row, L.eX, r.y + 3.5, r.e);
      if (r.life) put(row, L.lifeX, r.y + 3.5, r.life, { fill: col.line });
      /* As tall as the text beside the line, to point at; seen as a frame while the keyboard is on the level. */
      el('rect', { class: 'nz-scheme-hit', x: -2, y: f1(r.y - 5.5), width: f1(L.width + 4), height: 11, rx: 3, fill: 'transparent', 'data-screen': 1 }, row);
      point(row, { block: bi, level: r.i });
      /* A state of its own has a name to press, beside the level and not a part of what the level says. */
      if (r.name) o.name(rowsG, L.lifeX + (r.life ? textWidth(r.life, G.font) + 6 : 0), r.y + 3.5, r.name, G.font, { z: b.z, a: b.a, k: r.l.k, nuc: b.nuc });
      rows.set(r.i, row);
    }
    if (b.nuc || b.a) o.name(g, 2, lowest.y + 20, C.plainName(b.z, b.a, 0, b.nuc), G.name, { z: b.z, a: b.a, k: 0, nuc: b.nuc });

    /* The line down from the parent in the colour the chart gives the decay mode, and an arrow from it into each level fed. */
    if (b.side !== 'own') {
      const dir = b.side === 'right' ? 1 : -1;
      const bus = o.bus - p.x, tip = dir > 0 ? -2 : L.width + 4;
      const start = p.feedX - p.x;
      const fed = L.rows.filter((r) => L.cells.has(r.i));
      const hue = col.mode[C.primaryMode({ br: [[b.mode, 100]] })] || col.line;
      const feeds = el('g', {}, g);
      const foot = fed.length ? fed[fed.length - 1].y : 0;
      el('path', { d: `M${f1(bus)},${f1(o.lineY - p.y)} V${f1(foot)}`, stroke: hue, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }, feeds);
      const [mode, q] = headOf(b);
      const side = { 'text-anchor': dir > 0 ? null : 'end' };
      put(feeds, bus + dir * 9, o.lineY - p.y + 16, mode, { ...side, 'font-size': G.font + 1, 'font-weight': 700 });
      put(feeds, bus + dir * 9, o.lineY - p.y + 30, q, { ...side, fill: col.line });
      /* The columns, each number ending where its column does. */
      let cx = start + (dir > 0 ? 8 : 12);
      const ends = L.cols.map((c) => { cx += c.w; const end = cx; cx += G.gap; return { ...c, end }; });
      if (fed.length) for (const c of ends) put(feeds, c.end, fed[0].y - 17, c.head, { 'text-anchor': 'end', fill: col.muted });
      for (const r of fed) {
        const texts = L.cells.get(r.i);
        const f = b.scheme.feeds[r.l.feeds[0]];
        const share = Math.max(...r.l.feeds.map((i) => b.scheme.feeds[i].i || 0));
        el('path', { d: `M${f1(bus)},${f1(r.y)} H${f1(tip - dir * 6)}`, stroke: col.line, 'stroke-width': share >= 10 ? 1.8 : share >= 1 ? 1.2 : 0.8, 'stroke-dasharray': Number.isFinite(f.i) ? null : '4 3' }, feeds);
        el('path', { d: `M${f1(tip)},${f1(r.y)} l${-8 * dir},-3 v6 z`, fill: col.line }, feeds);
        for (const c of ends) if (texts[c.n]) put(feeds, c.end, r.y - 3, texts[c.n], { 'text-anchor': 'end' });
      }
    }

    const rays = new Map();
    for (const r of L.rays) {
      const ray = el('g', { class: 'nz-ray', 'data-i': r.i }, raysG);
      const ink = r.rank === 2 ? col.strong : r.rank === 1 ? col.line : col.muted;
      const head = r.rank === 2 ? [3.6, 9] : [3, 7.5];
      const long = r.y1 - r.y0;
      el('path', { d: `M${f1(r.x)},${f1(r.y0)} V${f1(r.y0 + Math.max(0, long - head[1] + 1))}`, class: 'nz-ray-line', stroke: ink, 'stroke-width': r.rank === 2 ? 2.4 : r.rank === 1 ? 1.5 : 0.9, 'stroke-dasharray': r.rank < 0 ? '4 3' : null }, ray);
      el('path', { d: `M${f1(r.x)},${f1(r.y1 - 0.5)} l${-head[0]},${-head[1]} h${2 * head[0]} z`, class: 'nz-ray-head', fill: ink }, ray);
      /* The label, on a rim of the ground's colour where it crosses the lines above. */
      const t = el('text', { transform: `translate(${f1(r.x + 3)} ${f1(r.y0 - 4)}) rotate(${-LEAN})`, stroke: col.bg, 'stroke-width': 3, 'stroke-linejoin': 'round', 'paint-order': 'stroke', fill: col.ink }, ray);
      richText(t, r.e, G.font);
      if (r.v) {
        const v = el('tspan', { dx: 5, fill: col.line }, t);
        richText(v, r.v, G.font);
      }
      el('rect', { class: 'nz-scheme-hit', x: f1(r.x - G.ray / 2 + 1), y: f1(r.y0), width: G.ray - 2, height: f1(Math.max(1, r.y1 - r.y0)), rx: 3, fill: 'transparent', 'data-screen': 1 }, ray);
      point(ray, { block: bi, ray: r.i });
      rays.set(r.i, ray);
    }
    return { rays, rows };
  }

  window.KVOT_ENSDF_SCHEME_SVG = { render, widthOf, short };
})();
