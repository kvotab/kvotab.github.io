/* ==========================================================================
   RTM.HTML: WHAT IS DONE TO A CHART BY HAND, KEPT WHEN IT IS DRAWN AGAIN

   Plotly shows the whole of a chart each time it is drawn, and the page
   draws its charts often: after a run, at each step of Try a number, as a
   species is ticked, as a tab is come back to. So a part of a chart zoomed
   in on is taken from it before each drawing and asked for in the next, and
   with it the curves put out by a press on their names, the pan chosen for
   the mouse and the way a surface is turned. rtm-ui-core.js asks for that
   around every drawing; what is kept, and what is let go, is said here, with
   no page and no Plotly in it:

     next(hand, about, data, layout)
                        a drawing with what was done by hand in it: { data,
                        layout, own, zoomed } -- `own`, what the page itself
                        asks of each axis, `zoomed`, the axes that show a part,
                        each with what it stood for when it was zoomed in on
     heard(view, said)  what Plotly says of a zoom, a pan or the whole chart
                        given back: `zoomed` kept as it is now
     took(view, chart)  what was done by hand to a chart as it stands

   A zoom is an axis's, and is kept while the axis stands for the same: it is
   linear or log as it was, has the title it had, and the range the page gives
   it, if it gives one. Where those are no measure of it -- a range that
   follows the numbers of a run, a title with the time in it, or one that is
   the same whatever is drawn -- the page says what the axis is of itself, in
   its uirevision, and that alone counts; or it says what the whole chart is
   (`about`), and its axes' ranges do not count. (The name is Plotly's, which
   is not told it: it goes by it in a way of its own, and brings a part back
   that has been let go.)
   Where it says a list of things, some may be gone from it, but none have
   come that were not there when it was zoomed in on and might be out of
   sight. And a zoom is let go where nothing drawn would be seen: the values'
   first, then the rest, so that a curve that has moved away is not looked for
   in an empty chart.

   One global, RtmView.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmView = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const AXIS = /^[xy]axis\d*$/;
  const SCENE = /^scene\d*$/;
  const NOTHING = { zoom: {}, out: [], drag: undefined, scenes: {} };

  /** What an axis stands for: its kind, and what it is of; and whether that is the same, to who looks at it, as it was. */
  function standsFor(axis, about) {
    const said = axis.uirevision !== undefined;
    const title = axis.title && typeof axis.title === 'object' ? axis.title.text : axis.title;
    return { kind: JSON.stringify([axis.type || '', said ? '' : title || '', about || '']),
      of: said ? axis.uirevision : about ? '' : JSON.stringify(axis.range || '') };
  }
  const same = (was, now) => was.kind === now.kind
    && (Array.isArray(was.of) && Array.isArray(now.of) ? now.of.every((v) => was.of.includes(v)) : was.of === now.of);

  /** Whether some of what is drawn lies where the zoomed axes reach, `reach` their two ends each: a point, or a line on its way. */
  function inSight(data, layout, reach) {
    const missing = (v) => v === null || v === undefined || Number.isNaN(v);
    return data.some((t) => {
      if (t.visible === false || t.visible === 'legendonly') return false;
      const axis = (d) => `${d}axis${String(t[`${d}axis`] || d).slice(1)}`;
      const at = ['x', 'y'].map((d) => {
        const ends = reach[axis(d)];
        const log = (layout[axis(d)] || {}).type === 'log';
        return { lo: ends && Math.min(...ends), hi: ends && Math.max(...ends), all: !ends, zero: log ? -Infinity : 0,
          of: (v) => (missing(v) ? NaN : !ends ? 0 : log ? Math.log10(v) : Number(v)) };
      });
      // Nothing of it is zoomed; or it is no curve and has no bars: a flow chart, a surface.
      if (at.every((a) => a.all) || !t.x || !t.y) return true;
      const [x, y] = at;
      const meets = (a, p, q) => a.all || (Math.max(p, q) >= a.lo && Math.min(p, q) <= a.hi);
      // A map is there from its first cell to its last.
      if (t.z) return meets(x, x.of(t.x[0]), x.of(t.x[t.x.length - 1])) && meets(y, y.of(t.y[0]), y.of(t.y[t.y.length - 1]));
      // A band stands on those under it, so its own numbers do not say how high; a bar reaches from zero to its number.
      if (t.stackgroup) Object.assign(y, { all: true, of: (v) => (missing(v) ? NaN : 0) });
      const bar = t.type === 'bar' ? (t.orientation === 'h' ? 0 : 1) : -1;
      const line = bar < 0 && !/^(markers|text)(\+text)?$/.test(t.mode || '');
      let from = null;
      for (let i = 0; i < Math.min(t.x.length, t.y.length); i++) {
        const p = [x.of(t.x[i]), y.of(t.y[i])];
        if (!p.every(Number.isFinite)) { from = null; continue; }
        const q = bar < 0 ? (line && from) || p : p.map((v, d) => (d === bar ? at[d].zero : v));
        if (meets(x, p[0], q[0]) && meets(y, p[1], q[1])) return true;
        from = p;
      }
      return false;
    });
  }

  function next(hand, about, data, layout) {
    const h = hand || NOTHING;
    const own = {};
    for (const a of Object.keys(layout).filter((k) => AXIS.test(k))) {
      own[a] = { is: standsFor(layout[a], about), range: layout[a].range ? [...layout[a].range] : null };
    }
    // Those put out stay out, unless there would be none left to see.
    const out = new Set(h.out);
    const kept = data.some((t) => !out.has(t.name)) ? data.map((t) => (out.has(t.name) && t.visible === undefined
      ? { ...t, visible: 'legendonly' } : t)) : data;
    let zoomed = Object.keys(h.zoom).filter((a) => own[a] && same(h.zoom[a].is, own[a].is));
    const seen = () => inSight(kept, layout, Object.fromEntries(zoomed.map((a) => [a, h.zoom[a].range])));
    if (!seen()) zoomed = zoomed.filter((a) => a[0] === 'x');
    if (!seen()) zoomed = [];
    const laid = { ...layout };
    for (const a of Object.keys(own)) {
      const { uirevision, ...axis } = layout[a];
      laid[a] = zoomed.includes(a) ? { ...axis, range: [...h.zoom[a].range], autorange: false } : axis;
    }
    // What the mouse does on a flat chart is not what it does on a surface, which it turns.
    const scenes = Object.keys(layout).filter((k) => SCENE.test(k));
    if (h.drag && !scenes.length && layout.dragmode === undefined) laid.dragmode = h.drag;
    // A second surface beside the first is turned as the first is, until it is turned itself.
    for (const s of scenes) laid[s] = { ...layout[s], ...(h.scenes[s] || h.scenes.scene) };
    return { data: kept, layout: laid, own, zoomed: new Map(zoomed.map((a) => [a, h.zoom[a].is])) };
  }

  function heard(view, said) {
    for (const [what, value] of Object.entries(said || {})) {
      const [, a, end] = /^([xy]axis\d*)\.(range\[[01]\]|range|autorange)$/.exec(what) || [];
      if (!a || !view.own[a]) continue;
      // A zoom or a pan gives an axis its ends one by one; the whole of it is given back by both at once, or left to Plotly.
      if (end.startsWith('range[')) view.zoomed.set(a, view.own[a].is);
      else if (end === 'range' || value === true) view.zoomed.delete(a);
    }
  }

  function took(view, chart) {
    const zoom = {};
    for (const [a, is] of view.zoomed) {
      const axis = chart.layout[a];
      const kind = (chart.full[a] || {}).type;
      // (An axis of names has other names on it another time, and the same stretch of it would be other names.)
      if (axis && axis.range && (kind === 'linear' || kind === 'log')) zoom[a] = { is, range: [...axis.range] };
    }
    const scenes = {};
    for (const s of Object.keys(chart.layout).filter((k) => SCENE.test(k))) {
      const { camera, dragmode } = chart.layout[s];
      scenes[s] = { ...(camera ? { camera } : {}), ...(dragmode ? { dragmode } : {}) };
    }
    return { zoom, out: chart.data.filter((t) => t.visible === 'legendonly').map((t) => t.name), drag: chart.layout.dragmode, scenes };
  }

  return { next, heard, took, inSight };
}));
